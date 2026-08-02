# LaserWeld AI Inspector v1.0

Flask + YOLOv8 web app for laser weld surface defect inspection.

## Folder structure

```
Weld_Inspection_App/
  app.py                  # Flask backend (loads best.pt, runs inference)
  best.pt                 # <-- put your trained YOLO weights here (not included)
  requirements.txt
  templates/
    index.html
  static/
    css/style.css
    js/app.js
    uploads/               # raw uploaded/captured images (auto-created)
    results/                # annotated result images (auto-created)
    history.json            # inspection history log (auto-created on first run)
```

## Setup

1. Place your trained weights file at the project root as `best.pt`
   (same folder as `app.py`).

2. Create a virtual environment (recommended) and install dependencies:

   ```
   python -m venv venv
   venv\Scripts\activate        # Windows
   source venv/bin/activate     # macOS/Linux

   pip install -r requirements.txt
   ```

3. Run the app:

   ```
   python app.py
   ```

4. Open your browser at:

   ```
   http://127.0.0.1:5000
   ```

## Features

- Choose Image (click-to-browse) or drag & drop upload
- Live camera capture (via `getUserMedia`) with a scanning-line overlay
- Run Inspection → sends the image to `/inspect`, which runs YOLOv8
  inference, draws bounding boxes on a copy of the image, and returns
  a JSON summary
- Good Weld / Bad Weld verdict with an animated confidence ring
- Per-defect confidence bars (Porosity, Crack, Undercut, Spatter, etc. —
  whatever classes your `best.pt` was trained on)
- Download the annotated result image
- Session inspection history (persisted to `static/history.json`),
  with a "Clear history" action

## Notes on the detection logic

- `CONFIDENCE_THRESHOLD` in `app.py` (default `0.25`) controls the
  minimum detection confidence YOLO must report for a box to count.
  Raise it if you're getting false positives, lower it if real defects
  are being missed.
- If no boxes are detected above the threshold, the sample is marked
  **Good Weld** with a fixed high pass-confidence (97.5%) for reporting
  purposes, since YOLO doesn't natively output a "no defect" confidence
  score — swap this for your own metric if you have one (e.g. from a
  separate binary classifier).
- History is stored as plain JSON for simplicity (final-year-project
  scale). Swap `load_history` / `save_history` in `app.py` for a real
  database (SQLite, etc.) if you need concurrent multi-user access.

## API reference

| Method | Route             | Purpose                                    |
|--------|-------------------|---------------------------------------------|
| GET    | `/`               | Renders the dashboard                       |
| POST   | `/inspect`        | Runs inference on an uploaded file or camera frame (JSON `{image: dataURL}`) |
| GET    | `/history`        | Returns inspection history as JSON          |
| POST   | `/history/clear`  | Clears inspection history                   |
| GET    | `/download/<file>`| Downloads an annotated result image         |
| GET    | `/health`         | Returns `{ok, model_loaded}` status         |
