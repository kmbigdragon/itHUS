/** Chạy trước mỗi lần commit, chỉ với những file đã git add. Có lỗi thì commit bị chặn. */
const config = {
  "*.{js,mjs,ts,tsx}": "eslint",
  // Kiểm tra kiểu phải xem cả dự án nên không truyền tên file
  "*.{ts,tsx}": () => "tsc --noEmit",
  "content/**/*.mdx": "node scripts/check-mdx.mjs",
};

export default config;
