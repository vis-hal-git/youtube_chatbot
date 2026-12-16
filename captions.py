"""Keep caption timestamps alongside the text used by both chat and Study Mode."""

import os
import re
from http.cookiejar import MozillaCookieJar

import requests
from youtube_transcript_api import YouTubeTranscriptApi


def usable_transcript(text):
    if not text:
        return False
    stripped = text.lstrip()
    return bool(stripped) and not stripped.lower().startswith((
        "this is a mock transcript provided because youtube blocked",
        "<!doctype html", "<html", "<?xml", "<transcript>", "<timedtext",
    ))


def group_captions(snippets):
    """Keep the actual start of each short passage, even when it starts at 0."""
    passages = []
    for start, raw_text in snippets:
        text = " ".join(raw_text.split())
        if not text:
            continue
        if not passages or len(passages[-1]["text"]) + len(text) > 450:
            passages.append({"start": int(start) if start is not None else None, "text": text})
        else:
            passages[-1]["text"] += " " + text
    if not passages:
        raise ValueError("No captions available")
    return passages


def video_passages(video):
    if video.get("passages"):
        return video["passages"]
    # Older sessions only have text. Avoid inventing times for those sources.
    return group_captions((None, word) for word in video["transcript"].split())


def youtube_captions(video_id, cookie_file):
    client = requests.Session()
    if cookie_file:
        jar = MozillaCookieJar(cookie_file)
        try:
            jar.load(ignore_discard=True, ignore_expires=True)
            client.cookies.update(jar)
        except OSError:
            pass
    if hasattr(YouTubeTranscriptApi, "list"):
        tracks = YouTubeTranscriptApi(http_client=client).list(video_id)
        english = next((t for t in tracks if t.language_code.split("-")[0] == "en"), None)
        data = (english or next(iter(tracks))).fetch()
    else:
        data = YouTubeTranscriptApi.get_transcript(video_id, cookies=cookie_file)
    return group_captions(
        (s.get("start"), s["text"]) if isinstance(s, dict) else (s.start, s.text)
        for s in data
    )


def fallback_captions(video_id, cookie_file):
    import yt_dlp

    options = {
        "skip_download": True, "quiet": True, "no_warnings": True,
        "cookiefile": cookie_file, "socket_timeout": 10, "noplaylist": True,
    }
    with yt_dlp.YoutubeDL(options) as downloader:
        info = downloader.extract_info(f"https://www.youtube.com/watch?v={video_id}", download=False)
    for tracks in (info.get("subtitles"), info.get("automatic_captions")):
        if not tracks:
            continue
        languages = sorted(tracks, key=lambda lang: not lang.startswith("en"))
        for lang in languages:
            url = next((t.get("url") for t in tracks[lang] if t.get("ext") == "json3"), None)
            if url:
                response = requests.get(url, timeout=10)
                response.raise_for_status()
                events = response.json()["events"]
                return group_captions(
                    (event["tStartMs"] / 1000 if "tStartMs" in event else None,
                     "".join(seg.get("utf8", "") for seg in event.get("segs", [])))
                    for event in events
                )
    raise ValueError("No subtitles available")


def fetch_captions(video_id):
    if not re.fullmatch(r"[\w-]{11}", video_id, re.ASCII):
        raise ValueError("Invalid YouTube video ID")
    cookie_file = "cookies.txt" if os.path.isfile("cookies.txt") else None
    try:
        return youtube_captions(video_id, cookie_file)
    except Exception:
        return fallback_captions(video_id, cookie_file)
