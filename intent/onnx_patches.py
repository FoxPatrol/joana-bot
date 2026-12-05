# Replaces gliner2's sort-based proposer code with topk, so torch.onnx can export the intent model.
# Source: export_script.py in https://huggingface.co/EmogheneAkpomedaye/gliner2.5-small-v1-onnx,
# by Pastel-Cloud OÜ, Apache-2.0. Copied 2026-12-05 and modified: _patch_proposer_for_export renamed
# patch_for_export, and the attention fix (exportable_attention) rewritten as a module function.
import torch


def patch_for_export():
    """Replace sort/argsort/scatter_reduce proposer internals with ONNX-safe topk versions.

    torch.sort(stable=True) has no ONNX symbolic ("Sort, Out parameter is not
    supported") and assemble_candidates uses scatter_reduce (opset>=18). We
    substitute topk everywhere. Consequences, both benign for inference:
      - tie order may differ from the Python path (affects only which duplicate
        copy survives), and
      - duplicate (start,end) pairs can occupy multiple candidate slots; the
        host dedupes by (start,end) when iterating candidates.
    """
    from gliner2.models.boundary import proposal as P

    def select_top_boundaries(logits, valid_mask, k):
        # Pad with k invalid sentinel slots before topk: the traced graph has
        # a CONSTANT k, but runtime inputs can have fewer boundaries than k
        # (ORT TopK errors when k > axis dim). Fake slots select last and are
        # zeroed via valid=False — same semantics as upstream invalid slots.
        pad_shape = list(logits.shape)
        pad_shape[-1] = k
        pad_logits = logits.new_full(pad_shape, -1.0e4)
        pad_valid = torch.zeros(pad_shape, dtype=valid_mask.dtype, device=valid_mask.device)
        masked = logits.masked_fill(~valid_mask, -1.0e4)
        padded = torch.cat([masked, pad_logits], dim=-1)
        padded_valid = torch.cat([valid_mask, pad_valid], dim=-1)
        scores, idx = torch.topk(padded, k, dim=-1)
        valid = torch.gather(padded_valid, -1, idx)
        scores = torch.where(valid, scores, torch.zeros_like(scores))
        idx = torch.where(valid, idx, torch.zeros_like(idx))
        return scores, idx, valid

    def merge_running_topk(current_scores, current_indices, block_scores, block_indices, k):
        scores = torch.cat([current_scores, block_scores], dim=-1)
        indices = torch.cat([current_indices, block_indices], dim=-1)
        take = min(k, scores.shape[-1])
        top_scores, order = torch.topk(scores, take, dim=-1)
        top_indices = torch.gather(indices, -1, order)
        return top_scores, top_indices

    def assemble_candidates(pair_starts, pair_ends, pair_scores, pair_valid, query_mask, *,
                            capacity, n_boundaries, gold_pairs=None, gold_mask=None,
                            gold_injection_prob=1.0, generator=None):
        pre_valid = pair_valid & query_mask.unsqueeze(-1)
        floor = -1.0e4
        scores = torch.where(pre_valid, pair_scores, torch.full_like(pair_scores, floor))
        take = min(capacity, scores.shape[-1])
        _, order = torch.topk(scores, take, dim=-1)
        starts = torch.gather(pair_starts, -1, order)
        ends = torch.gather(pair_ends, -1, order)
        selected_valid = torch.gather(pre_valid, -1, order)
        indices = torch.stack((starts, ends), dim=-1)
        indices = torch.where(selected_valid.unsqueeze(-1), indices, torch.zeros_like(indices))
        if take < capacity:
            pad = capacity - take
            indices = torch.nn.functional.pad(indices, (0, 0, 0, pad))
            selected_valid = torch.nn.functional.pad(selected_valid, (0, pad), value=False)
        pre_keys = pair_starts * n_boundaries + pair_ends
        return indices, selected_valid, torch.zeros_like(selected_valid), pre_keys, pre_valid

    P.select_top_boundaries = select_top_boundaries
    P.merge_running_topk = merge_running_topk
    P.assemble_candidates = assemble_candidates
    # pool.py binds select_top_boundaries at import time (from ... import),
    # so it needs the patched name in its own namespace as well.
    from gliner2.models.boundary import pool as Pool

    Pool.select_top_boundaries = select_top_boundaries
    Pool.merge_running_topk = merge_running_topk

    # _deduplicate_pool: replace stable-sort dedup with topk selection.
    # Duplicates may occupy extra slots; identical (start,end) keys produce
    # identical pair_logits, so the decoded span set is unchanged (the host
    # dedupes by (start,end) when consuming candidates).
    def _deduplicate_pool_export(keys, scores, valid, capacity, n_boundaries):
        # Same constant-k padding trick: pad scores/keys/valid by `capacity`
        # sentinel slots so topk(capacity) never exceeds the axis dim and the
        # output is always exactly `capacity` wide (fixed C for the host).
        floor = -1.0e4
        scores = torch.where(valid, scores, torch.full_like(scores, floor))
        pad_shape = list(scores.shape)
        pad_shape[-1] = capacity
        pad_scores = scores.new_full(pad_shape, floor)
        pad_keys = keys.new_zeros(pad_shape)
        pad_valid = torch.zeros(pad_shape, dtype=valid.dtype, device=valid.device)
        scores_p = torch.cat([scores, pad_scores], -1)
        keys_p = torch.cat([keys, pad_keys], -1)
        valid_p = torch.cat([valid, pad_valid], -1)
        _, order = torch.topk(scores_p, capacity, dim=-1)
        selected_keys = keys_p.gather(-1, order)
        selected_valid = valid_p.gather(-1, order)
        return selected_keys, selected_valid

    Pool._deduplicate_pool = _deduplicate_pool_export

    # DocumentCandidatePool.forward: the per-query quota ranking uses
    # torch.argsort inline. Replace forward with the inference-only copy
    # that uses topk (identical selection up to exact ties).
    import math as _math
    from gliner2.models.boundary.indexing import gather_rows as _gather_rows
    from gliner2.models.boundary.constants import MASK_LOGIT as _MASK
    from gliner2.models.boundary.proposal import (  # patched topk versions
        select_top_boundaries as _select_top,
    )

    def _pool_forward_export(
        self,
        boundary_states,  # [B,N,D]
        boundary_mask,    # [B,N]
        query_mask,       # [B,Q]
        start_logits,     # [B,Q,N]
        end_logits,       # [B,Q,N]
        *,
        gold_pairs=None,
        gold_mask=None,
        gold_injection_prob=1.0,
        return_stats=False,
        generator=None,
    ):
        if gold_pairs is not None or return_stats:
            raise RuntimeError("export pool forward supports inference only")
        from gliner2.models.boundary.pool import PooledCandidates

        b, n, d = boundary_states.shape
        q = query_mask.shape[1]
        floor = torch.full_like(start_logits, _MASK)
        q_boundary = boundary_mask.unsqueeze(1) & query_mask.unsqueeze(-1)
        union_start = torch.where(q_boundary, start_logits, floor).amax(1)
        union_end = torch.where(q_boundary, end_logits, floor).amax(1)
        union_valid = boundary_mask & query_mask.any(-1, keepdim=True)

        _, starts, starts_valid = _select_top(
            union_start.unsqueeze(1), union_valid.unsqueeze(1), self.pool_boundary_top_k,
        )
        _, ends, ends_valid = _select_top(
            union_end.unsqueeze(1), union_valid.unsqueeze(1), self.pool_boundary_top_k,
        )
        starts = starts[:, 0]
        ends = ends[:, 0]
        starts_valid = starts_valid[:, 0]
        ends_valid = ends_valid[:, 0]
        ks, ke = starts.shape[1], ends.shape[1]
        pair_s = starts.unsqueeze(-1).expand(b, ks, ke).reshape(b, -1)
        pair_e = ends.unsqueeze(1).expand(b, ks, ke).reshape(b, -1)
        pair_valid = (
            starts_valid.unsqueeze(-1)
            & ends_valid.unsqueeze(1)
            & (ends.unsqueeze(1) > starts.unsqueeze(-1))
        ).reshape(b, -1)

        start_all = self.start_projection(boundary_states)
        end_all = self.end_projection(boundary_states)
        selected_start = _gather_rows(start_all, pair_s)
        selected_end = _gather_rows(end_all, pair_e)
        compat = (selected_start * selected_end).sum(-1) / _math.sqrt(d)
        union_pair_score = (
            compat
            + union_start.gather(1, pair_s.clamp(0, n - 1))
            + union_end.gather(1, pair_e.clamp(0, n - 1))
        )

        quota = min(self.min_pool_per_query, pair_s.shape[-1])
        if quota:
            s_idx = pair_s.clamp(0, start_logits.shape[2] - 1).unsqueeze(1).expand(b, q, -1)
            e_idx = pair_e.clamp(0, end_logits.shape[2] - 1).unsqueeze(1).expand(b, q, -1)
            per_query = (
                start_logits.gather(2, s_idx)
                + end_logits.gather(2, e_idx)
                + compat.unsqueeze(1)
            )
            per_query_valid = pair_valid.unsqueeze(1) & query_mask.unsqueeze(-1)
            # topk instead of argsort (export-safe; same selection up to ties).
            # Pad with quota invalid sentinels first: quota may exceed the
            # number of pairs at runtime (constant-k graph).
            pq = per_query.masked_fill(~per_query_valid, _MASK)
            pad_pq = pq.new_full(list(pq.shape)[:-1] + [quota], _MASK)
            pad_v = torch.zeros_like(pad_pq, dtype=per_query_valid.dtype)
            ranked = torch.topk(torch.cat([pq, pad_pq], -1), quota, dim=-1).indices.clamp(max=per_query_valid.shape[-1] - 1)
            quota_valid_pre = torch.cat([per_query_valid, pad_v], -1).gather(-1, ranked)
            quota_s = s_idx.gather(-1, ranked)
            quota_e = e_idx.gather(-1, ranked)
            quota_valid = quota_valid_pre.reshape(b, -1)
            quota_keys = (quota_s * n + quota_e).reshape(b, -1)
            rank_bonus = torch.arange(
                quota, 0, -1, device=boundary_states.device,
                dtype=union_pair_score.dtype,
            )
            quota_scores = (
                union_pair_score.new_full((b, q, quota), -_MASK * 0.5)
                + rank_bonus.view(1, 1, quota)
            ).reshape(b, -1)
        else:
            quota_keys = pair_s.new_zeros((b, 0))
            quota_scores = union_pair_score.new_zeros((b, 0))
            quota_valid = pair_valid.new_zeros((b, 0))

        global_keys = pair_s * n + pair_e
        all_keys = torch.cat((quota_keys, global_keys), -1)
        all_scores = torch.cat((quota_scores, union_pair_score.detach()), -1)
        all_valid = torch.cat((quota_valid, pair_valid), -1)

        with torch.no_grad():
            selected_keys, selected_valid = Pool._deduplicate_pool(
                all_keys, all_scores, all_valid, self.pool_size, n
            )
        selected_keys = torch.where(
            selected_valid, selected_keys, torch.zeros_like(selected_keys)
        )
        selected_s = torch.div(selected_keys, n, rounding_mode="floor")
        selected_e = selected_keys - selected_s * n
        indices = torch.stack((selected_s, selected_e), -1)
        indices = torch.where(
            selected_valid.unsqueeze(-1), indices, torch.zeros_like(indices)
        )
        gs = _gather_rows(start_all, selected_s)
        ge = _gather_rows(end_all, selected_e)
        selected_compat = (gs * ge).sum(-1) / _math.sqrt(d)
        selected_score = (
            selected_compat
            + union_start.gather(1, selected_s.clamp(0, n - 1))
            + union_end.gather(1, selected_e.clamp(0, n - 1))
        )
        selected_score = selected_score.masked_fill(~selected_valid, _MASK)
        selected_compat = torch.where(
            selected_valid, selected_compat, torch.zeros_like(selected_compat)
        )
        return PooledCandidates(
            indices=indices,
            mask=selected_valid,
            proposal_logits=selected_score,
            gold_mask=None,
            compat_logits=selected_compat,
            stats=None,
        )

    Pool.DocumentCandidatePool.forward = _pool_forward_export
    print("  [patch] pool internals replaced with topk versions (ONNX-safe)")


def exportable_attention(block, states, mask):
    # Plain matmul/softmax attention, since SDPA and torch.eye do not export.
    b, n, d = states.shape
    qkv = block.qkv_projection(block.norm(states)).view(b, n, 3, block.num_heads, block.head_dim)
    query, key, value = qkv.permute(2, 0, 3, 1, 4)
    scores = torch.matmul(query, key.transpose(-2, -1)) * block.head_dim ** -0.5
    allowed = mask.view(b, 1, 1, n)
    if block.window > 0:
        positions = torch.arange(n)
        allowed = allowed & ((positions.unsqueeze(1) - positions.unsqueeze(0)).abs() <= block.window).view(1, 1, n, n)
    idx = torch.arange(n)
    allowed = allowed | (idx.unsqueeze(0) == idx.unsqueeze(1)).view(1, 1, n, n)
    attended = torch.matmul(torch.softmax(scores.masked_fill(~allowed, -1.0e4), -1), value)
    update = block.dropout(block.output_projection(attended.transpose(1, 2).reshape(b, n, d)))
    return (states + update) * mask.unsqueeze(-1).to(states.dtype)
