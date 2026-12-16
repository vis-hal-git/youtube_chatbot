# VidMind

Study YouTube lectures and PDFs in one workspace. Ask questions across sources, follow references back to a video timestamp or PDF page, and turn a single source into study notes, flashcards, and a quiz.

![FastAPI](https://img.shields.io/badge/FastAPI-005571?style=for-the-badge&logo=fastapi)
![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-4EA94B?style=for-the-badge&logo=mongodb&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-412991?style=for-the-badge&logo=openai&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)

## Try a study session

1. **Add a source.** Paste a YouTube link, search by keyword and select a result, or choose **Upload PDF → Choose PDF**. A PDF works on its own.
2. **Compare sources.** Use **Sources → Add source** to add a second item. In **Chat**, choose **All sources** or focus on one item. Try asking “How does the lecture explain gradient descent differently from the textbook? Give an example from each.”
3. **Check the references.** Open a PDF citation to read the extracted text for that page. Video references open YouTube at the relevant time when timing data is available.
4. **Create a study set.** Open **Study Notes**, select the source you want to study, and click **Create study set**. Each source has its own set and progress within the session.
5. **Resume later.** Search **History** by session name or message and select **Resume chat**. To download a conversation, open **Chat → Export** and choose Markdown, plain text, or PDF.

| Study tab | What you can do |
| --- | --- |
| Study Notes | Read the overview and mark individual topics as reviewed. |
| Flashcards | Flip each card and choose **Got it** or **Review again**. |
| Quiz | Answer multiple-choice questions, read explanations, and retake the quiz to improve your best score. |
| Progress | Check reviewed topics, known cards, and quiz results. Return to topics linked to missed questions or flagged cards. |

## Quick start

Clone the repository and choose either the Python or Docker setup below.

```bash
git clone https://github.com/vis-hal-git/youtube_chatbot.git
cd youtube_chatbot
```

### Configure the app

Create a file named `.env` beside `server.py`. Replace the OpenAI placeholder with your key and keep this file private.

```dotenv
OPENAI_API_KEY=your_openai_api_key
YOUTUBE_API_KEY=
MONGO_URI=mongodb://127.0.0.1:27017/
```

- `OPENAI_API_KEY` powers text embeddings, chat, and study set generation.
- `YOUTUBE_API_KEY` is optional. Leave it empty to use direct video links and PDF uploads. For keyword search, enable [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com), create a key under **APIs & Services → Credentials**, and restrict it to that API. Set the key and restart VidMind.
- `MONGO_URI` points to a running MongoDB instance. For MongoDB Atlas, replace the local URI with your connection string. The app uses the database `VIDMindm`. Docker Compose supplies its own connection string.

### Run with Python

Use Python 3.12 and start MongoDB first if you are using a local database.

**Windows PowerShell**

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r Requirements.txt
.\.venv\Scripts\python.exe -m uvicorn server:app --reload
```

**macOS or Linux**

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r Requirements.txt
.venv/bin/python -m uvicorn server:app --reload
```

### Run with Docker Compose

With Docker running and `.env` configured, start the app and MongoDB together.

```bash
docker compose up --build
```

Compose publishes ports `8000` and `27017`. Stop any local services using those ports before starting the stack. Run `docker compose down` to stop the containers and keep the database in the `mongo-data` volume.

Open [VidMind](http://127.0.0.1:8000) or explore the [interactive API documentation](http://127.0.0.1:8000/docs).

## Source requirements

- **YouTube** — VidMind reads captions. Use **Search filters → Only videos with captions** to narrow results. If a transcript is unavailable, try another video or upload a PDF of the lecture notes.
- **PDF** — Upload an unlocked PDF with selectable text, up to **10 MB**, **300 pages**, and **500,000 extracted characters**. VidMind skips pages without readable text. Run optical character recognition (OCR) on scanned documents before uploading.
- **Long sources** — Study sets sample passages across the source. Check the original material for details the generated notes may omit.

## Storage and privacy

MongoDB stores sessions, messages, video transcripts, extracted PDF text by page, study sets, and progress. VidMind discards the original PDF after extraction. Personal **Notes** and **Bookmarks** are temporary and disappear when you reload the page.

VidMind sends source text and questions to OpenAI for AI features. Only upload material you are comfortable processing this way.

**Before public deployment**, add authentication and isolate each user's sessions. The current app shares history and source content across visitors. Keep MongoDB private, including port `27017` if you host the Compose stack on AWS.

## How it works

For chat, VidMind uses LangChain and OpenAI `text-embedding-3-small` to index source passages in memory with FAISS. It retrieves passages relevant to the question and sends them to GPT-4o-mini to generate an answer.

| File | Purpose |
| --- | --- |
| `server.py` | FastAPI routes, YouTube search, PDF extraction, and chat |
| `captions.py` | YouTube caption retrieval and passage grouping |
| `study.py` | Study set generation, quiz answers, and progress |
| `database.py`, `models.py` | MongoDB operations and data models |
| `export_utils.py` | Conversation exports |
| `index.html`, `styles.css`, `app.js` | Workspace layout, styling, and interactions |
| `assets/study.js` | Study tabs and review controls |
| `Requirements.txt`, `Dockerfile`, `docker-compose.yml` | Dependencies and container setup |

## Author

Vishal · [@vis-hal-git](https://github.com/vis-hal-git)
