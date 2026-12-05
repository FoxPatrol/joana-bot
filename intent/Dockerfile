FROM python:3.12-slim
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.15.0
RUN pip install --no-cache-dir "gliner2[local]==2.2.0" transformers==5.26.0
# Pinned, so a rebuild gives the same answers.
RUN python -c "from huggingface_hub import snapshot_download as d; d('fastino/GLiNER2.5-multi-Decide', revision='36e46e4c94b7307e8bd59b23b6dfa36519a23269', local_dir='/model', allow_patterns=['*.json','*.safetensors'])" \
 && chmod -R a+rX /model
# Nothing said may leave the machine: the model loads from disk only.
ENV HF_HUB_OFFLINE=1
ENV PYTHONUNBUFFERED=1
COPY server.py /app/server.py
WORKDIR /app
USER nobody
CMD ["python", "server.py"]
