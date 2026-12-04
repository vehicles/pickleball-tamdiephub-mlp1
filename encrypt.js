const fs = require('fs');

// Đọc file HTML gốc chứa code thật của bạn (đặt tên là source.html)
const htmlContent = fs.readFileSync('source.html', 'utf8');

// Mã hóa an toàn hỗ trợ tiếng Việt Unicode
const encodedData = btoa(encodeURIComponent(htmlContent).replace(/%([0-9A-F]{2})/g, function(match, p1) {
    return String.fromCharCode('0x' + p1);
}));

// Đóng gói vào lớp vỏ bảo vệ
const protectedHtml = `<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>FHN Pickleball Club - Điều Hành Giải Đấu</title>
</head>
<body>
    <script>
        try {
            const base64 = "${encodedData}";
            const binString = atob(base64);
            const bytes = Uint8Array.from(binString, (m) => m.codePointAt(0));
            const decodedHtml = new TextDecoder().decode(bytes);
            document.open();
            document.write(decodedHtml);
            document.close();
        } catch (e) {
            document.body.innerHTML = "<h3>Lỗi giải mã nội dung trang web!</h3>";
        }
    </script>
</body>
</html>`;

// Xuất ra file index.html chính thức để đưa lên GitHub
fs.writeFileSync('index.html', protectedHtml, 'utf8');
console.log('Đã mã hóa thành công file index.html!');