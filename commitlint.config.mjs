/** Lời nhắn commit: "feat: thêm bài Thuật toán Prim". Xem mục Gửi Pull Request trong README. */
const config = {
  extends: ["@commitlint/config-conventional"],
  rules: {
    // Cho phép mở đầu bằng chữ hoa, ví dụ "feat: MAT3514 thêm chương 7"
    "subject-case": [0],
    // Phần giải thích bên dưới viết dài bao nhiêu cũng được
    "body-max-line-length": [0],
    "footer-max-line-length": [0],
  },
};

export default config;
