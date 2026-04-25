# 🚪 Doorbell

> **世界中のどこかのドアを、いま、ノックする。**
> A door, somewhere in the world. Knock on it.

Doorbell は、世界地図上に浮かぶ「誰かのドア」をノックして、
見知らぬ誰かの "今" に出会うための、新しい地理ベースのSNSです。

## ✨ Features

- 🌍 **世界地図にドアを置く** — 地球上のどこにでも、自分のドアを設置できる
- 🚪 **ドアをノックする** — 世界中のドアをタップすると、その人のメッセージが現れる
- 💌 **手紙を交換する** — 短い手紙を交換して、見知らぬ誰かと心を通わせる
- 🌌 **完全クライアントサイド** — APIキー不要、ログイン不要、プライバシーも安心
- 📱 **PWA対応** — ホーム画面に追加して、アプリのように使える

## 🎯 Why Doorbell?

> "いつか、本物のどこでもドアを作る。
>  その前に、心のドアを世界に開けたかった。"

Doorbell は、ある高校生が「いつか本物のどこでもドアを作りたい」という夢の途中で生まれました。
物理的な距離をゼロにする前に、まずは心の距離をゼロにする。
それが、このサービスの哲学です。

## 🛠 Tech Stack

| Layer | Tech |
|-------|------|
| Map   | [Leaflet](https://leafletjs.com/) + CARTO Dark Tiles (free) |
| Storage | `localStorage` (zero-backend) |
| Audio | Web Audio API (procedural knock sound) |
| Hosting | GitHub Pages |

**No API keys. No backend. No tracking. No ads.**

## 🚀 Local Development

```bash
git clone https://github.com/guttyanneruuuuuu/service8.git
cd service8
# Just open index.html, or:
python3 -m http.server 8000
# then visit http://localhost:8000
```

## 🌐 Live Demo

👉 https://guttyanneruuuuuu.github.io/service8/

## 📜 License

MIT — Build something beautiful with this.

---
*Made with ❤️ by a high schooler who dreams of building the real Anywhere Door.*
