# An image to export the trained model to ONNX, not a service. Run it with npm run intent:export.
FROM python:3.12-slim
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.15.0
RUN pip install --no-cache-dir "gliner2[local]==2.2.0" transformers==5.26.0
# Only for export.py.
RUN pip install --no-cache-dir onnx==1.20.1 onnxruntime==1.24.1 onnxscript==0.6.2
# Nothing said may leave the machine: the model loads from disk only.
ENV HF_HUB_OFFLINE=1
ENV PYTHONUNBUFFERED=1
COPY export.py onnx_patches.py /app/
WORKDIR /app
USER nobody
CMD ["python", "export.py"]
