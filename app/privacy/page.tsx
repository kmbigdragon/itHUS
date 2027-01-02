import type { Metadata } from "next";

const title = "Chính sách quyền riêng tư | itHUS";
const description =
  "itHUS và bigdragon.info.vn thu thập thông tin gì, quảng cáo Google AdSense dùng cookie ra sao và cách tắt quảng cáo cá nhân hoá.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/privacy" },
  openGraph: {
    title,
    description,
    url: "/privacy",
    siteName: "itHUS",
    locale: "vi_VN",
    type: "website",
  },
};

const EMAIL = "kuanmin.bigdragon.56@gmail.com";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10">
      <h2 className="mb-3 text-xl font-bold text-primary">{title}</h2>
      <div className="space-y-3 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-6">
        {children}
      </div>
    </section>
  );
}

function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-secondary underline underline-offset-2 hover:text-primary"
    >
      {children}
    </a>
  );
}

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 leading-7 sm:px-6 sm:py-14">
      <h1 className="text-3xl font-bold text-primary">
        Chính sách quyền riêng tư
      </h1>
      <p className="mt-2 text-sm text-primary/60">Cập nhật ngày 02/01/2027</p>

      <p className="mt-6">
        Trang này áp dụng cho <strong>ithus.bigdragon.info.vn</strong> và{" "}
        <strong>bigdragon.info.vn</strong>, do Trần Đăng Quang Minh (Big DragoN)
        quản lý. Bạn đọc bài mà không cần tạo tài khoản, cũng không phải điền
        tên hay email.
      </p>

      <Section title="Quảng cáo">
        <p>Hai trang web hiển thị quảng cáo của Google AdSense.</p>
        <ul>
          <li>
            Các bên thứ ba, trong đó có Google, dùng cookie để hiển thị quảng
            cáo dựa trên những lần bạn đã vào trang này hoặc các trang web khác.
          </li>
          <li>
            Cookie quảng cáo giúp Google và các đối tác của Google chọn quảng
            cáo cho bạn dựa trên việc bạn vào trang này và các trang khác trên
            Internet.
          </li>
          <li>
            Khi quảng cáo được tải, các bên này có thể đặt và đọc cookie trên
            trình duyệt của bạn, hoặc dùng web beacon và địa chỉ IP để thu thập
            thông tin.
          </li>
        </ul>
        <p>
          Bạn có thể tắt quảng cáo cá nhân hoá trong{" "}
          <ExternalLink href="https://www.google.com/settings/ads">
            Cài đặt quảng cáo của Google
          </ExternalLink>
          , hoặc tắt cookie quảng cáo của các bên khác tại{" "}
          <ExternalLink href="https://www.aboutads.info/choices/">
            aboutads.info
          </ExternalLink>
          . Khi đó quảng cáo vẫn hiện nhưng không còn chọn theo sở thích của
          bạn.
        </p>
        <p>
          Google giải thích cách họ dùng dữ liệu tại trang{" "}
          <ExternalLink href="https://policies.google.com/technologies/partner-sites">
            Cách Google sử dụng thông tin từ các trang web dùng dịch vụ của
            Google
          </ExternalLink>
          .
        </p>
      </Section>

      <Section title="Thống kê lượt xem trên itHUS">
        <p>
          itHUS có máy chủ riêng để đếm lượt xem bài giảng. Khi bạn mở một bài,
          máy chủ ghi lại:
        </p>
        <ul>
          <li>bài bạn mở, thời điểm mở và thời gian đọc;</li>
          <li>loại thiết bị: máy tính, máy tính bảng hay điện thoại;</li>
          <li>
            số lần bấm chép code, mở hoặc tải PDF, mở liên kết ra ngoài. Phần
            này chỉ đếm theo bài, không gắn với người bấm.
          </li>
        </ul>
        <p>
          Để không đếm trùng, trình duyệt của bạn giữ một mã ngẫu nhiên tên là{" "}
          <code className="rounded bg-primary/5 px-1.5 py-0.5 text-sm">
            ithus-visitor
          </code>{" "}
          trong localStorage. Máy chủ chỉ lưu mã này ở dạng đã băm, không kèm
          tên, email hay địa chỉ IP.
        </p>
        <p>
          Địa chỉ IP được ghi riêng trong nhật ký hoạt động của máy chủ, cùng
          với bài đã mở và loại thiết bị, để phát hiện lỗi và chặn truy cập phá
          hoại. Nhật ký tự xoá sau 30 ngày.
        </p>
        <p>
          Số liệu tổng hợp được công khai ở trang thống kê. Dữ liệu này không
          được bán hay chuyển cho bên quảng cáo.
        </p>
      </Section>

      <Section title="Nền sáng, tối">
        <p>
          itHUS theo cài đặt sáng hoặc tối của máy. Nếu bạn bấm nút để chọn khác
          với máy, trình duyệt nhớ lựa chọn đó trong localStorage với tên{" "}
          <code className="rounded bg-primary/5 px-1.5 py-0.5 text-sm">
            ithus-theme
          </code>
          . Lựa chọn này không được gửi đi đâu.
        </p>
      </Section>

      <Section title="Dịch vụ bên ngoài">
        <ul>
          <li>
            <strong>Cloudflare</strong> và <strong>Netlify</strong> phân phối
            trang web, nên có xử lý địa chỉ IP và thông tin trình duyệt của bạn.
            Xem chính sách của{" "}
            <ExternalLink href="https://www.cloudflare.com/privacypolicy/">
              Cloudflare
            </ExternalLink>{" "}
            và{" "}
            <ExternalLink href="https://www.netlify.com/privacy/">
              Netlify
            </ExternalLink>
            .
          </li>
          <li>
            <strong>Google Maps</strong> được nhúng ở bigdragon.info.vn. Khi bản
            đồ hiện ra, Google nhận được địa chỉ IP của bạn và có thể đặt cookie
            theo{" "}
            <ExternalLink href="https://policies.google.com/privacy">
              chính sách của Google
            </ExternalLink>
            .
          </li>
        </ul>
      </Section>

      <Section title="Bạn có thể làm gì">
        <ul>
          <li>
            Chặn hoặc xoá cookie trong cài đặt trình duyệt. Bài giảng vẫn đọc
            được bình thường.
          </li>
          <li>
            Xoá dữ liệu trang web của itHUS trong trình duyệt để bỏ mã{" "}
            <code className="rounded bg-primary/5 px-1.5 py-0.5 text-sm">
              ithus-visitor
            </code>
            . Lần sau vào, bạn được tính là người đọc mới.
          </li>
          <li>Gửi email để hỏi hoặc yêu cầu xoá dữ liệu liên quan đến bạn.</li>
        </ul>
      </Section>

      <Section title="Thay đổi và liên hệ">
        <p>
          Khi chính sách thay đổi, nội dung mới và ngày cập nhật sẽ được ghi ở
          trang này. Mọi câu hỏi xin gửi về{" "}
          <a
            href={`mailto:${EMAIL}`}
            className="text-secondary underline underline-offset-2 hover:text-primary"
          >
            {EMAIL}
          </a>
          .
        </p>
      </Section>
    </div>
  );
}
