# Training the CITIA-IS leaf classifier

This guide takes you from leaf photos to a working AI result in
CITIA-IS. It covers the photo folders, training YOLOv8n-cls, checking
how good the model is, and connecting it to the backend.

The backend is already finished. It only needs one file from you: the
trained model, `mahogany_cls.pt`.

---

## 1. What the model must be

The backend refuses any model that breaks these rules. It logs the
reason and carries on without AI, so a wrong model can never mislabel
reports.

| Rule | Value |
| --- | --- |
| Type | YOLOv8n-cls, **classification** (not detection) |
| Classes | Exactly three, spelled exactly: `Mahogany`, `Non-Mahogany`, `Non-Tree` |
| Class order | 0 = Mahogany, 1 = Non-Mahogany, 2 = Non-Tree |
| File | `backend/models/mahogany_cls.pt` |

Ultralytics numbers classes alphabetically by folder name. Name the
folders exactly as above and the order comes out right by itself.

## 2. Collect the photos

**How many:** aim for about **200 photos per class** at first (600 in
total). More is better, especially for Mahogany and Non-Mahogany.

**Mahogany:** leaves of *Swietenia macrophylla*.

**Non-Mahogany:** leaves of other trees, especially ones that look
similar, such as Narra, Molave and Yemane. The model learns most from
the hard cases.

**Non-Tree:** photos with no tree leaf in them, such as ground, walls,
sky, hands, paper, food and plants that are not trees. This is what the
model answers when someone photographs the wrong thing.

**What makes a good training photo:**

- One leaf or leaflet group, clearly visible, as a community member
  would take it on a phone.
- A mix of conditions: sun and shade, different angles, top and
  underside of the leaf, plain and busy backgrounds.
- Photos from all three study areas: Palao Medical, Dalipuga and the NPC
  area.
- No bark-only or whole-tree photos in this leaf-only model. Keep those
  separately for documentation.
- No people's faces, and no house numbers or other details that identify
  someone's home.

**Record where every photo came from** in a spreadsheet: file name,
class, who took it, the date, the study area, and the tree's ID (see
step 3). Your thesis paper will need this, and so will any photo you did
not take yourself (with its licence).

**Check the labels.** One wrongly labelled photo teaches the model the
wrong thing. Ideally a CENRO officer or a botanist confirms the
Mahogany and Non-Mahogany labels.

## 3. Arrange the folders

```
citia-dataset/
  train/
    Mahogany/
    Non-Mahogany/
    Non-Tree/
  val/
    Mahogany/
    Non-Mahogany/
    Non-Tree/
  test/
    Mahogany/
    Non-Mahogany/
    Non-Tree/
```

Split the photos about **70% train, 15% val, 15% test**.

**Split by tree, not by photo.** This is the most common mistake. If
five photos of the same tree are spread across train and test, the
model has already seen that tree, and the test score will look better
than the model really is.

- Give every tree an ID in your spreadsheet (for example `PAL-012`).
- Put all photos of one tree in the same split.
- Keep the **test** photos untouched until the very end. Use them once,
  to report the final result.

## 4. Train

Train **outside** the CITIA-IS project, for example in Google Colab
(free, with a GPU) or in a separate Python environment on your laptop.
Training downloads PyTorch, which is large; the backend does not need it
until the end.

### In Google Colab

1. Zip `citia-dataset` and upload it to Google Drive.
2. In a new Colab notebook, choose **Runtime → Change runtime type →
   GPU**.
3. Run:

```python
from google.colab import drive
drive.mount("/content/drive")
!unzip -q /content/drive/MyDrive/citia-dataset.zip -d /content

!pip install ultralytics
!pip show ultralytics        # write down the version number

from ultralytics import YOLO

model = YOLO("yolov8n-cls.pt")   # pretrained starting point
model.train(
    data="/content/citia-dataset",
    epochs=50,
    imgsz=224,
    batch=32,
    patience=15,     # stops early when it stops improving
    seed=42,         # makes the run repeatable
    name="citia-v1",
)
```

When it finishes, the trained model is at
`runs/classify/citia-v1/weights/best.pt`. Download it.

**Write down** for your paper: the Ultralytics version, the number of
photos in each class and split, the settings above, and the date.

### Settings you may change

| Setting | Meaning | When to change it |
| --- | --- | --- |
| `epochs` | How many passes over the photos | Raise to 100 if accuracy is still rising at the end |
| `imgsz` | Image size the model sees | Keep 224 |
| `batch` | Photos per step | Lower to 16 if you run out of memory |
| `patience` | Stop after this many epochs without improvement | Keep 15 |

## 5. Check how good it is

Run the model once on the **test** photos it has never seen:

```python
model = YOLO("runs/classify/citia-v1/weights/best.pt")
metrics = model.val(data="/content/citia-dataset", split="test")
print(metrics.top1)   # accuracy, from 0 to 1
```

This also saves a **confusion matrix** image in the run folder. It shows,
for each true class, what the model answered. Look especially at:

- **Mahogany predicted as Non-Mahogany:** missed sightings.
- **Non-Mahogany predicted as Mahogany:** false alarms; for example a
  Narra leaf taken for Mahogany.

For the thesis, report:

- the test accuracy
- precision and recall for each class, read from the confusion matrix
- the number of test photos in each class
- examples of mistakes, and why you think they happened

A model that is only right on photos like its training photos is not
ready. Before relying on it, also try photos taken fresh in the study
areas on an ordinary phone.

## 6. Connect it to CITIA-IS

1. **Copy the model** to `backend/models/mahogany_cls.pt`. Git ignores
   this file, so it is never uploaded to GitHub.
2. **Install Ultralytics in the backend** (ask Claude to do this as an
   approved step). Use the **same version** you trained with, so the
   model file loads correctly.
3. **Name the model** in `backend/.env`, for example:

   ```
   MODEL_VERSION=yolov8n-cls-citia-v1-2026-12
   ```

   Every AI result is saved with this name, so you can always tell which
   model made it. Change it whenever you install a new model.
4. **Restart the backend.** Open http://localhost:8000/health and check
   that it shows `"inference_ready": true`. If it says false, the
   backend's terminal shows the reason (for example, wrong class names).
5. **Test it** on the Identify a Tree page with a Mahogany, a
   Non-Mahogany and a Non-Tree photo that were **not** in the dataset.

Only ever load model files you trained yourself. A `.pt` file can run
code when it is loaded.

### Low confidence

When the model's confidence is below **70%**, CITIA-IS marks the result
as low confidence, and staff see a warning on the report. Once you know
your model's accuracy, you can change this with
`LOW_CONFIDENCE_THRESHOLD` in `backend/.env` (a number from 0 to 100).
Reports that were already saved keep the threshold they were saved
with.

## 7. Training a better model later

- Keep the spreadsheet and the dataset folders; add photos to them.
- Retrain, check against the same test photos, and compare.
- Install the new model only if it is better, and give it a new
  `MODEL_VERSION` name.
- Reports already in the database keep the name of the model that
  classified them.

## Checklist

- [ ] About 200 photos per class, labels checked
- [ ] Spreadsheet: source, date, study area and tree ID for every photo
- [ ] Folders split 70 / 15 / 15 **by tree**
- [ ] Trained; Ultralytics version and settings written down
- [ ] Test accuracy and confusion matrix recorded
- [ ] Tried on fresh phone photos from the study areas
- [ ] `best.pt` copied to `backend/models/mahogany_cls.pt`
- [ ] Ultralytics installed in the backend (same version)
- [ ] `MODEL_VERSION` set in `backend/.env`
- [ ] `/health` shows `"inference_ready": true`
- [ ] Tested on the Identify a Tree page
