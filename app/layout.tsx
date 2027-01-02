import type { Metadata, Viewport } from "next";
import { Google_Sans, JetBrains_Mono } from "next/font/google";
import { Footer } from "@/components/Footer";
// import { Analytics } from "@vercel/analytics/next";

import "./globals.css";
import "katex/dist/katex.min.css";
import Navbar from "@/components/Navbar";
import ScrollToTop from "@/components/ScrollToTop";
import { NavigationProgress } from "@/components/NavigationProgress";
import { THEME_SCRIPT } from "@/utils/theme";

const googleSans = Google_Sans({
  variable: "--font-google-sans",
  subsets: ["vietnamese"],
});

const jetBrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["vietnamese"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://ithus.bigdragon.info.vn"),
  title: "itHUS - From Big DragoN",
  description:
    "itHUS tổng hợp bài học các môn Toán - Tin tại Trường ĐH Khoa học Tự nhiên, ĐHQGHN (HUS): Lập trình cơ bản, Lập trình hướng đối tượng, Toán rời rạc, Lý thuyết Galois, Phương trình vi phân, Phương trình đạo hàm riêng, Học máy, Tối ưu hóa, Giải tích số, Thực hành tính toán, Thị giác máy tính, Hệ thống máy tính, Phân tích thống kê nhiều chiều, Khai phá dữ liệu lớn, Cơ sở dữ liệu, Cấu trúc dữ liệu và thuật toán.",
  openGraph: { siteName: "itHUS", locale: "vi_VN", type: "website" },
};

export const viewport: Viewport = {
  // Có ngay trong HTML nên máy đang ở nền tối không bị loé trắng lúc chờ CSS
  colorScheme: "light dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`${googleSans.className} ${jetBrainsMono.variable} h-full antialiased scroll-smooth`}
      data-scroll-behavior="smooth"
      // THEME_SCRIPT thêm data-theme trước khi React chạy
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <NavigationProgress />
        <Navbar />
        {/* overflow-x-clip (không phải hidden) để position: sticky bên trong vẫn hoạt động */}
        <main className="flex-1 pt-16 overflow-x-clip">{children}</main>
        <ScrollToTop />
        <Footer />
        {/* <Analytics /> */}
      </body>
    </html>
  );
}
