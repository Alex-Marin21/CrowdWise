# Detection

Counts people in crowd videos with **YOLO11m**. It shows how real counts could be collected in the park. This is a separate demo: the app does not use it.

![28 people detected in one frame](../docs/images/detection.jpg)

## How it works

The notebook [`notebook56fccedd1e.ipynb`](notebook56fccedd1e.ipynb) reads each video frame by frame, detects every person and writes the count in the corner of the new video.

| Setting | Value |
|---|---|
| Model | `yolo11m.pt`, pretrained, class `person` |
| Image size | 1280 |
| Minimum confidence | 0.25 |

## Run it

1. Open the notebook in Kaggle.
2. Attach your `.mp4` clips as a dataset, in a folder named `hackstage`. The notebook expects five clips; change the `assert` line for another number.
3. Turn on a GPU (T4) and Internet, then choose **Run All**.

The processed videos are large, so they are kept on the [`branch_detectie`](../../../tree/branch_detectie) branch.

## Limits

It counts the people visible in one frame. People hidden behind others are missed, and a count for a whole zone would need several cameras.
