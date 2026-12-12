import asyncio
from datetime import datetime, timezone
from functools import lru_cache
import io
import logging
import os
from pathlib import Path
import tempfile

from fastapi import FastAPI
from fastapi import File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from PIL import Image, UnidentifiedImageError

logger = logging.getLogger(__name__)
VISION_CONFIDENCE_THRESHOLD = 0.25

app = FastAPI(title="RackSight API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class TelemetryReading(BaseModel):
    timestamp: str
    temperature: float


class TelemetryRequest(BaseModel):
    server_id: str
    readings: list[TelemetryReading]


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "datacenter-guardian"}


@app.post("/api/telemetry/predict")
def predict(request: TelemetryRequest):
    temperatures = [reading.temperature for reading in request.readings]
    latest = temperatures[-1] if temperatures else 0.0
    probability = min(0.98, max(0.02, (latest - 25) / 40))
    if probability >= 0.75:
        level = "CRITICAL"
    elif probability >= 0.45:
        level = "WARNING"
    else:
        level = "NORMAL"
    return {
        "server_id": request.server_id,
        "risk_probability": round(probability, 2),
        "risk_level": level,
        "model_version": "demonstration_v1",
        "prediction_timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/servers")
def servers():
    return [
        {"id": "SRV-01", "name": "SRV-01", "location": "Rack A-01", "status": "critical"},
        {"id": "SRV-02", "name": "SRV-02", "location": "Rack A-02", "status": "warning"},
        {"id": "SRV-03", "name": "SRV-03", "location": "Rack B-04", "status": "normal"},
        {"id": "SRV-04", "name": "SRV-04", "location": "Rack B-06", "status": "normal"},
    ]


@app.post("/api/vision/analyze")
async def analyze_vision(file: UploadFile = File(...)):
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image must be 10 MB or smaller.")

    try:
        image = Image.open(io.BytesIO(content))
        image_format = image.format
        image.verify()
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.") from exc

    suffixes = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}
    if image_format not in suffixes:
        raise HTTPException(status_code=415, detail="Use a JPEG, PNG, or WebP image.")

    image_path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=suffixes[image_format], delete=False) as image_file:
            image_file.write(content)
            image_path = image_file.name
        detections = await asyncio.to_thread(_predict_components, image_path)
    except FileNotFoundError as exc:
        raise HTTPException(
            status_code=503,
            detail="Trained vision model is not installed. Run the image training script first.",
        ) from exc
    except ImportError as exc:
        raise HTTPException(
            status_code=503,
            detail="Install the vision dependencies from requirements-vision.txt.",
        ) from exc
    except Exception as exc:
        logger.exception("Local component detection failed")
        raise HTTPException(status_code=500, detail="Component detection failed.") from exc
    finally:
        if image_path and os.path.exists(image_path):
            os.remove(image_path)

    return {
        "model_version": "dc_ops_yolov8n_seg",
        "image_name": file.filename,
        "detections": detections,
        "count": len(detections),
    }


@lru_cache(maxsize=1)
def _load_vision_model():
    model_path = Path(
        os.getenv("VISION_MODEL_PATH", "models/vision/dc_ops_components_best.pt")
    ).resolve()
    if not model_path.is_file():
        raise FileNotFoundError(model_path)
    from ultralytics import YOLO

    return YOLO(str(model_path))


def _predict_components(image_path: str) -> list[dict[str, object]]:
    model = _load_vision_model()
    detections = []
    result = model.predict(
        image_path,
        imgsz=640,
        conf=VISION_CONFIDENCE_THRESHOLD,
        device="cpu",
        verbose=False,
    )[0]
    if result.boxes is None:
        return detections
    polygons = result.masks.xy if result.masks is not None else []
    for index, box in enumerate(result.boxes):
        class_id = int(box.cls[0].item())
        polygon = polygons[index] if index < len(polygons) else []
        detections.append(
            {
                "class_id": class_id,
                "class_name": result.names[class_id],
                "confidence": round(float(box.conf[0].item()), 4),
                "box": [round(float(value), 1) for value in box.xyxy[0].tolist()],
                "polygon": [
                    [round(float(point[0]), 1), round(float(point[1]), 1)]
                    for point in polygon
                ],
            }
        )
    return sorted(detections, key=lambda detection: float(detection["confidence"]), reverse=True)
