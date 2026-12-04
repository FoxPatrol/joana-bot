#!/usr/bin/env python3
"""Summarize the current session's token usage and cost per agent.

Runs as a Stop hook (reads the hook JSON on stdin and prints a `systemMessage`,
which is shown to the user only and never enters Claude's context),
or by hand: `python3 .claude/hooks/session_cost.py <transcript.jsonl>`.
"""
import glob
import json
import os
import sys
from collections import defaultdict

# USD per million tokens: (input, output, cache_read). Cache writes are priced
# from input: 1.25x for the 5-minute TTL, 2x for the 1-hour TTL.
PRICES = {
    "claude-fable-5-2": (8.00, 40.00, 0.20),
    "claude-fable-5-1": (10.00, 50.00, 0.25),
    "claude-opus-5-5": (4.00, 20.00, 0.20),
    "claude-sonnet-5-5": (2.00, 10.00, 0.20),
    "claude-haiku-5-5": (0.10, 0.50, 0.01),
}
# Haiku 5.5 prompts over 100K tokens are billed at a higher tier.
HAIKU_LONG = (0.50, 2.50, 0.05)
BASELINE = "claude-opus-5-5"


def price_for(model, prompt_tokens):
    for key, p in PRICES.items():
        if model.startswith(key):
            if key == "claude-haiku-5-5" and prompt_tokens > 100_000:
                return HAIKU_LONG
            return p
    return None


def cost(model, u):
    prompt = u["input"] + u["cache_read"] + u["cache_write_5m"] + u["cache_write_1h"]
    p = price_for(model, prompt)
    if p is None:
        return None
    inp, out, read = p
    return (
        u["input"] * inp
        + u["output"] * out
        + u["cache_read"] * read
        + u["cache_write_5m"] * inp * 1.25
        + u["cache_write_1h"] * inp * 2.0
    ) / 1e6


def usage_of(msg):
    u = msg.get("usage") or {}
    cc = u.get("cache_creation") or {}
    write_total = u.get("cache_creation_input_tokens", 0) or 0
    w1h = cc.get("ephemeral_1h_input_tokens", 0) or 0
    w5m = cc.get("ephemeral_5m_input_tokens", write_total - w1h) or 0
    return {
        "input": u.get("input_tokens", 0) or 0,
        "output": u.get("output_tokens", 0) or 0,
        "cache_read": u.get("cache_read_input_tokens", 0) or 0,
        "cache_write_5m": w5m,
        "cache_write_1h": w1h,
    }


def read_jsonl(path):
    try:
        with open(path) as f:
            for line in f:
                try:
                    yield json.loads(line)
                except json.JSONDecodeError:
                    continue
    except OSError:
        return


def agent_types_from_main(main_path):
    """Map agentId -> subagent_type using the Agent tool calls in the main transcript."""
    tool_inputs, mapping = {}, {}
    for rec in read_jsonl(main_path):
        content = (rec.get("message") or {}).get("content")
        if isinstance(content, list):
            for block in content:
                if isinstance(block, dict) and block.get("type") == "tool_use" and block.get("name") in ("Agent", "Task"):
                    tool_inputs[block.get("id")] = block.get("input") or {}
                if isinstance(block, dict) and block.get("type") == "tool_result":
                    res = rec.get("toolUseResult")
                    if isinstance(res, dict) and res.get("agentId"):
                        inp = tool_inputs.get(block.get("tool_use_id"), {})
                        mapping[res["agentId"]] = inp.get("subagent_type") or "general-purpose"
    return mapping


def subagent_label(path, id_to_type):
    stem = os.path.basename(path)[: -len(".jsonl")]
    agent_id = stem[len("agent-"):] if stem.startswith("agent-") else stem
    meta = os.path.join(os.path.dirname(path), stem + ".meta.json")
    try:
        with open(meta) as f:
            m = json.load(f)
        label = m.get("agentType") or m.get("subagent_type") or m.get("name")
        if label:
            return label
    except (OSError, json.JSONDecodeError):
        pass
    if agent_id in id_to_type:
        return id_to_type[agent_id]
    for rec in read_jsonl(path):
        label = rec.get("agentType") or rec.get("subagentType")
        if label:
            return label
        if rec.get("agentId") in id_to_type:
            return id_to_type[rec["agentId"]]
    return f"subagent {agent_id[:8]}"


def collect(main_path):
    # (label, model) -> {message_id: usage}; keyed by message id because one API
    # response is written as several transcript records sharing the same usage.
    rows = defaultdict(dict)
    id_to_type = agent_types_from_main(main_path)

    def add(label, rec):
        if rec.get("type") != "assistant":
            return
        msg = rec.get("message") or {}
        model = msg.get("model")
        if not model or model == "<synthetic>" or not msg.get("usage"):
            return
        key = msg.get("id") or rec.get("requestId") or rec.get("uuid")
        rows[(label, model)][key] = usage_of(msg)

    for rec in read_jsonl(main_path):
        add("subagent (sidechain)" if rec.get("isSidechain") else "orchestrator", rec)

    session_dir = main_path[: -len(".jsonl")]
    for path in sorted(glob.glob(os.path.join(session_dir, "**", "*.jsonl"), recursive=True)):
        label = subagent_label(path, id_to_type)
        for rec in read_jsonl(path):
            add(label, rec)

    # Cost is summed per request, because the Haiku long-prompt tier depends on
    # each request's prompt size, not the agent's total.
    out = []
    for (label, model), msgs in rows.items():
        total, c, opus = defaultdict(int), 0.0, 0.0
        for u in msgs.values():
            for k, v in u.items():
                total[k] += v
            mc = cost(model, u)
            c = None if c is None or mc is None else c + mc
            opus += cost(BASELINE, u)
        out.append((label, model, dict(total), c, opus))
    out.sort(key=lambda r: (r[0] != "orchestrator", r[0], r[1]))
    return out


def fmt_cost(c):
    if c is None:
        return "n/a"
    if 0 < c < 0.005:
        return "<$0.01"
    return f"${c:.2f}"


def fmt_tokens(n):
    for div, suffix in ((1e9, "B"), (1e6, "M"), (1e3, "k")):
        if n >= div:
            return f"{n / div:.1f}{suffix}"
    return str(n)


def render(rows):
    # One short line per agent: the Stop hook's message is shown as plain text
    # in a proportional font, so tables don't align.
    lines = []
    total, all_opus, used_agents = 0.0, 0.0, False
    for label, model, u, c, opus in rows:
        hit = u["cache_read"]
        miss = sum(u.values()) - hit
        name = label[:1].upper() + label[1:]
        lines.append(
            f"{name} ({model.replace('claude-', '')}) cost: {fmt_cost(c)}, "
            f"{fmt_tokens(miss)}/{fmt_tokens(hit)} (miss/hit) tokens"
        )
        if c is None:
            continue
        total += c
        all_opus += opus
        used_agents |= label != "orchestrator"
    if used_agents and all_opus > 0:
        saved = all_opus - total
        lines.append(
            f"Session cost was {fmt_cost(total)} (saved {fmt_cost(saved)}, {saved / all_opus * 100:.0f}%). "
            f"All Opus 5.5 cost would have been {fmt_cost(all_opus)}."
        )
    else:
        lines.append(f"Session cost was {fmt_cost(total)} (no agents used yet).")
    return "\n".join(lines)


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else None
    from_hook = path is None
    if from_hook:
        try:
            path = json.load(sys.stdin).get("transcript_path")
        except (json.JSONDecodeError, AttributeError):
            path = None
    if not path or not os.path.exists(path):
        return
    text = render(collect(path))
    if from_hook:
        print(json.dumps({"systemMessage": text}))
    else:
        print(text)


if __name__ == "__main__":
    main()
