# Werewolf Game - Web公開ガイド

このアプリケーションを **Render** (無料) でWeb公開する手順です。

## 前提条件
- GitHubアカウント
- Renderアカウント（無料で作成可能）

## 手順

### 1. GitHubリポジトリの準備

#### 1-1. リポジトリ作成
1. GitHubで新しいリポジトリを作成
   - リポジトリ名: `werewolf-game` (任意)
   - Public または Private

#### 1-2. コードをプッシュ
```bash
cd c:\Users\S032\Desktop\卒業制作\werewolf_scaffold

# Gitリポジトリ初期化
git init

# ファイルを追加
git add .

# コミット
git commit -m "Initial commit"

# GitHubリポジトリと接続（YOUR_USERNAMEを自分のユーザー名に変更）
git remote add origin https://github.com/YOUR_USERNAME/werewolf-game.git

# プッシュ
git branch -M main
git push -u origin main
```

### 2. Renderでデプロイ

#### 2-1. Renderアカウント作成
1. [Render](https://render.com) にアクセス
2. GitHubアカウントでサインアップ

#### 2-2. Web Serviceを作成
1. ダッシュボードで「New +」→「Web Service」を選択
2. GitHubリポジトリを接続
3. `werewolf-game` リポジトリを選択
4. 設定を入力:
   - **Name**: `werewolf-game`（任意の名前）
   - **Region**: `Singapore`（日本に最も近い）
   - **Branch**: `main`
   - **Root Directory**: 空欄のまま
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: `Free`

5. 「Create Web Service」をクリック

#### 2-3. デプロイ完了
- 数分でデプロイが完了します
- URLが発行されます（例: `https://werewolf-game-xxxx.onrender.com`）

### 3. アクセス

発行されたURLにアクセスすると、ゲームが利用可能になります！

## 注意事項

### 無料プランの制限
- **スリープ**: 15分間アクセスがないとスリープ状態になります
  - 次回アクセス時に起動まで数十秒かかります
- **稼働時間**: 月750時間まで無料
- **メモリ**: 512MB

### スリープ対策（オプション）
定期的にアクセスするサービス（Uptime Robot等）を使用して、スリープを防ぐことができます。

## トラブルシューティング

### デプロイが失敗する場合
1. `package.json`の`engines`フィールドを確認
2. ログを確認して不足している依存関係をインストール

### Socket.IOが接続できない場合
1. CORS設定を確認（server.js - 既に設定済み）
2. クライアント側のSocket.IO URLを確認

## カスタムドメイン（オプション）

Renderの有料プランにアップグレードすると、独自ドメインを使用できます。

## 代替デプロイ先

### Railway
- 手順が似ている
- URL: https://railway.app

### Fly.io
- より技術的
- URL: https://fly.io

---

## サポート

問題が発生した場合は、Renderのドキュメントを参照してください:
https://render.com/docs
