# Kể Chuyện AI — Trình Đọc Tiểu Thuyết Tiếng Việt (VieNeu-TTS)

Công cụ Text-to-Speech chạy local giúp nghe tiểu thuyết, truyện dài từ file **PDF**, **TXT** hoặc văn bản dán trực tiếp với giọng đọc tiếng Việt truyền cảm (48 kHz) từ **VieNeu-TTS v3 Turbo**.

## Tính năng chính
- **Nhập truyện đa dạng**: Kéo thả file `.pdf`, `.txt`, `.md` hoặc dán trực tiếp đoạn văn dài.
- **Tách chương & làm sạch PDF**: Tự động dọn số trang, nối dòng bị ngắt giữa chừng trong PDF và nhận diện mục lục (`Chương 1`, `Hồi 1`, `Phần 1`...).
- **25+ giọng đọc VieNeu-TTS v3 Turbo**: Ưu tiên các giọng kể chuyện / đọc truyện truyền cảm (Bắc, Trung, Nam) ở chất lượng 48 kHz.
- **Trải nghiệm nghe sách nói**:
  - Highlight đoạn đang đọc & tự động cuộn theo giọng đọc (bấm vào bất kỳ đoạn nào để nhảy tới nghe ngay).
  - Tự động tải trước 2 đoạn tiếp theo để chuyển đoạn mượt mà, lưu cache `.wav` trên ổ đĩa.
  - Điều chỉnh **Tốc độ đọc** (`0.75x` – `1.50x`), **Độ biểu cảm** (`temperature`), **Nghỉ giữa đoạn**, **Cỡ chữ**, **Hẹn giờ tắt**, giao diện **Đêm / Giấy ấm**.
  - Lưu tủ sách & tiến độ đọc trong trình duyệt, xuất cả chương thành file `.wav`.

## Cài đặt & Chạy trên máy (Windows / macOS / Linux)

Yêu cầu: **Python 3.10+**

```bash
git clone <link-repo-cua-ban>
cd novel-tts-reader
pip install -r requirements.txt
```

Chạy ứng dụng:
- **Windows**: Double-click `run.bat`
- **Terminal**:
  ```bash
  python -m uvicorn app:app --host 127.0.0.1 --port 8765
  ```
Sau đó mở trình duyệt tại: `http://127.0.0.1:8765`

*(Lần chạy đầu tiên, `vieneu` sẽ tự tải model VieNeu-TTS v3 Turbo về máy).*

## Chạy bằng Docker

```bash
docker build -t novel-tts-reader .
docker run -p 8765:8765 novel-tts-reader
```

## Share cho người khác cùng mạng Wi-Fi hoặc qua Internet
- **Cùng Wi-Fi (LAN)**: Đổi `--host 127.0.0.1` thành `--host 0.0.0.0` rồi truy cập qua `http://<IP-may-ban>:8765`.
- **Qua Internet (Tunnel)**: Chạy `cloudflared tunnel --url http://127.0.0.1:8765` để lấy link HTTPS tạm thời.
