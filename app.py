import os
import re
import joblib
import requests
import spacy
import shap
import numpy as np
from flask import Flask, request, jsonify
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

MODEL_NAME = "Logistic Regression (TF-IDF)"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

model = joblib.load(os.path.join(BASE_DIR, "model.pkl"))
vectorizer = joblib.load(os.path.join(BASE_DIR, "vectorizer.pkl"))

nlp = spacy.load("en_core_web_sm")

_background = vectorizer.transform(["placeholder text"])
explainer = shap.LinearExplainer(model, _background)

GOOGLE_API_KEY = os.environ.get("GOOGLE_API_KEY", "")


def clean_text(text):
    text = text.lower()
    text = re.sub(r"http\S+|www\.\S+", " ", text)
    text = re.sub(r"[^a-z0-9\s]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def extract_entities(text):
    doc = nlp(text[:5000])
    out, seen = [], set()
    for ent in doc.ents:
        if ent.label_ in ("PERSON", "ORG", "GPE"):
            key = (ent.label_, ent.text)
            if key not in seen:
                seen.add(key)
                out.append({"label": ent.label_, "value": ent.text})
    return out[:20]


def shap_top_words(text, k=5):
    cleaned = clean_text(text)
    X = vectorizer.transform([cleaned])
    sv = explainer.shap_values(X)
    if isinstance(sv, list):
        sv = sv[1]
    sv = np.asarray(sv).ravel()
    feature_names = vectorizer.get_feature_names_out()
    nz = X.nonzero()[1]
    if len(nz) == 0:
        return []
    contribs = [(feature_names[i], float(sv[i])) for i in nz]
    contribs.sort(key=lambda x: abs(x[1]), reverse=True)
    return [
        {"word": w, "value": v, "direction": "FAKE" if v > 0 else "REAL"}
        for w, v in contribs[:k]
    ]


def google_factcheck(query):
    if not GOOGLE_API_KEY or not query:
        return []
    try:
        r = requests.get(
            "https://factchecktools.googleapis.com/v1alpha1/claims:search",
            params={"query": query, "key": GOOGLE_API_KEY,
                    "languageCode": "en", "pageSize": 3},
            timeout=10,
        )
        r.raise_for_status()
        claims = r.json().get("claims", [])
    except Exception as e:
        print("factcheck error:", e)
        return []
    out = []
    for c in claims[:3]:
        review = (c.get("claimReview") or [None])[0]
        if not review:
            continue
        out.append({
            "verdict": review.get("textualRating", "Unknown"),
            "publisher": (review.get("publisher") or {}).get("name", "Unknown"),
            "claim": c.get("text", ""),
        })
    return out


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "model": MODEL_NAME}), 200


@app.route("/predict", methods=["POST"])
def predict():
    data = request.get_json(silent=True) or {}
    text = (data.get("text") or "").strip()
    if not text:
        return jsonify({"error": "empty text"}), 400

    cleaned = clean_text(text)
    X = vectorizer.transform([cleaned])

    pred = int(model.predict(X)[0])
    proba = model.predict_proba(X)[0]
    confidence = float(proba[pred])

    # Jruvika: 1 = REAL, 0 = FAKE  (check data.csv if unsure)
    label = "REAL" if pred == 1 else "FAKE"

    return jsonify({
        "prediction": label,
        "confidence": confidence,
        "model": MODEL_NAME,
        "entities": extract_entities(text),
        "shap_words": shap_top_words(text, k=5),
        "fact_checks": [],
    }), 200


@app.route("/factcheck", methods=["POST"])
def factcheck():
    data = request.get_json(silent=True) or {}
    return jsonify({"claims": google_factcheck((data.get("query") or "").strip())}), 200


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
