# Hướng dẫn phát trực tiếp có tỷ số bằng PRISM Live

Dành cho Ban Tổ chức (BTC) và người cầm máy quay ở từng sân.

## Cách hoạt động

```
Trọng tài bấm điểm trên trang giải ──► Firebase ──► Trang bảng tỷ số (overlay.html, nền trong suốt)
                                                              │ lớp phủ Web
Camera điện thoại ──────────────────────────────────► PRISM Live ──► YouTube / Facebook Live
                                                                          │ BTC gắn link như cũ
                                                       Trang giải: nút ▶ Xem trực tiếp ở từng trận
```

- Bảng tỷ số hiện **logo giải**, **tên đội hoặc cặp VĐV** và **tỷ số**, đè lên góc hình camera.
- Tỷ số đổi ngay khi trọng tài bấm +1 trên trang giải (trễ dưới 1 giây).
- Mỗi sân có **một link dùng cả buổi**: bảng tự hiện trận đang đấu trên sân đó. Trận vừa kết thúc được giữ tỷ số 1 phút rồi tự chuyển sang trận kế tiếp.
- Chức năng **gắn link YouTube / Facebook cho từng trận vẫn giữ nguyên**. Khán giả xem trên trang giải như trước, chỉ khác là video giờ có tỷ số.

Nội dung bảng theo thể thức:

| Thể thức | Dòng tên lớn | Dòng nhỏ | Số điểm |
|---|---|---|---|
| MLP cuộn sóng | Tên đội | Cặp đang ra sân (đổi theo sóng) | Điểm của trận |
| MLP chuẩn | Tên đội | Cặp của trận nhỏ đang đánh | Điểm trận nhỏ đang đánh, kèm "Trận nhỏ 2-1" |
| Đôi cố định, chia cặp, vua sân, Thụy Sĩ, loại kép | Tên hai VĐV của cặp | | Điểm của trận |
| Đơn | Tên VĐV | | Điểm của trận |
| Xoay cặp cá nhân | Tên hai VĐV đang ghép cặp | | Điểm của trận |

---

## 1. BTC chuẩn bị (một lần cho mỗi giải)

1. Mở trang giải ở **chế độ BTC** → tab **Điều hành / Lượt trận**. Khung **📺 Phát trực tiếp có tỷ số** nằm ngay trên danh sách trận.
2. **Logo giải**: bấm **🖼️ Chọn logo**, chọn ảnh từ máy. Ảnh PNG nền trong suốt là đẹp nhất. Ảnh được tự thu nhỏ còn 256 px. Chưa chọn thì dùng logo CLB Tam Điệp.
3. **Tên giải trên bảng tỷ số** (không bắt buộc): tên trên hub dài quá thì gõ tên ngắn hơn rồi bấm **Lưu**.
4. Mỗi sân có một dòng với **📋 Sao chép link**, **▦ Mã QR** và **👁 Xem thử**. Gửi link (hoặc cho quét mã QR) tới người quay sân đó.

Dạng link: `https://vehicles.github.io/pickleball-tamdiephub-mlp1/overlay.html?giai=<mã sự kiện>&san=1`

> Không cần sửa Firebase Rules: bảng tỷ số chỉ đọc dữ liệu giải đang mở công khai; logo và tên lưu trong cùng nhánh dữ liệu giải mà BTC đã có quyền ghi.

## 2. Chuẩn bị kênh phát

Dùng chung hướng dẫn tạo kênh YouTube / Fanpage Facebook như các giải trước:

- YouTube: kênh phải được **xác minh số điện thoại** và **bật phát trực tiếp** trước ít nhất 24 giờ.
- Facebook: phát từ **Fanpage** của giải hoặc CLB.
- Nên tạo **một buổi phát cho mỗi sân, mỗi buổi** (VD "Sân 1 · Sáng 13/12"). Mọi trận trên sân đó dùng chung một link xem.

## 3. Người quay cài PRISM Live (mỗi điện thoại)

1. Cài **PRISM Live Studio** (miễn phí) trên iPhone hoặc Android, đăng nhập bằng tài khoản Google / Facebook / Naver.
2. Trong PRISM chọn nền tảng phát: **YouTube** (chọn đúng kênh) hoặc **Facebook** (chọn Fanpage). PRISM đăng nhập thẳng, không cần stream key.
3. Đặt chất lượng **720p, 30 fps** nếu mạng 4G; 1080p chỉ khi mạng thật khỏe.
4. Xoay **ngang** điện thoại, gắn chân máy, khung hình thấy trọn sân.

## 4. Gắn bảng tỷ số vào PRISM

1. Ở màn hình phát của PRISM (My Studio), bấm **Widget** → chọn **Web**.
2. Dán link bảng tỷ số của sân mình (mở camera quét mã QR ở khung Phát trực tiếp rồi bấm sao chép).
3. Kéo khung Web cho **phủ toàn màn hình**: bảng tỷ số tự nằm ở góc trên bên trái, phần còn lại trong suốt.
   - Muốn đặt widget nhỏ ở một góc thay vì phủ toàn màn hình, thêm `&gon=1` vào cuối link: bảng sẽ lấp đầy khung widget.
4. Kiểm tra trên màn hình xem trước: thấy logo, tên đội / cặp và tỷ số là xong. Bấm **Phát** (Go Live).

PRISM cho tối đa 4 lớp Web trên một máy. Một lớp là đủ cho bảng tỷ số.

### Tùy chỉnh thêm trên link

| Thêm vào cuối link | Tác dụng |
|---|---|
| `&vitri=tr` | Bảng ở góc trên bên phải (`bl` dưới trái, `br` dưới phải) |
| `&co=130` | Phóng to 130% (từ 50 tới 200) |
| `&gon=1` | Bảng lấp đầy khung widget (dùng khi widget nhỏ) |
| `&logo=0` | Ẩn logo |
| `&tran=M5` thay cho `&san=1` | Chỉ hiện đúng trận M5 (VD chung kết) |
| `&nen=xanh` | Nền xanh để xem thử trên máy tính |

## 5. Trong lúc thi đấu

- **Trọng tài bấm từng điểm** trên trang giải (không chỉ nhập kết quả cuối trận) thì tỷ số trên video mới chạy theo.
- Bảng tự chọn trận đang đấu của sân. Nếu chọn sai (VD hai trận cùng sân đang mở), BTC bấm **📺 Lên sóng** ở trận cần hiện; bấm lại (**Bỏ ghim**) để trở về tự động.
- Sau khi bắt đầu phát, người quay sao chép **link xem** của buổi phát gửi BTC. BTC bấm **🔗 Gắn link livestream** ở các trận của sân đó như trước. Khán giả bấm **▶ Xem trực tiếp** để xem video có tỷ số ngay trên trang giải.

## 6. Mẹo thực tế

- **Mạng**: mỗi máy phát 720p cần tải lên ổn định khoảng 4–5 Mbps. Nhiều sân chung một Wi-Fi dễ nghẽn; nên dùng 4G/5G riêng cho máy quay.
- **Pin và nhiệt**: phát 2–3 giờ cần sạc dự phòng, tránh nắng chiếu thẳng vào máy, bật chế độ không làm phiền.
- **Thử trước giải 1 ngày**: phát thử một trận ở chế độ "Không công khai" để kiểm tra vị trí và cỡ chữ bảng tỷ số. Nếu lớp Web trên máy không trong suốt, dùng `&gon=1` và đặt widget nhỏ ở góc hình.

## 7. Dùng Larix Broadcaster thay cho PRISM

Larix cũng nhận cùng link bảng tỷ số: **Settings → Overlays → thêm Web widget**, dán link, bật cho chế độ đang phát. Phát lên YouTube / Facebook bằng **URL + stream key** RTMP. Lưu ý bản Larix miễn phí hiện giới hạn thời lượng và có hình mờ trên video; bản Premium tính phí theo tháng.

## 8. Dùng OBS trên máy tính

Thêm nguồn **Browser**, dán link bảng tỷ số, đặt kích thước 1920×1080 (hoặc 1280×720). Nền đã trong suốt sẵn.
