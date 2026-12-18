# MediFlow AI Microservice (FastAPI)

Provides Speech-to-Text hooks, SOAP clinical note drafting, longitudinal patient summary helpers, and lab report reference-range explanations.

## Local Setup

```bash
cd ai-service
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export GEMINI_API_KEY="your_server_side_gemini_key"
uvicorn main:app --host 0.0.0.0 --port 8001 --reload
```

Then set `AI_SERVICE_URL=http://localhost:8001` in your backend environment. When `AI_SERVICE_URL` is unset, the Node.js backend falls back seamlessly to direct `@google/genai` server-side calls and structured clinical parsing.
