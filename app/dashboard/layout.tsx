import { Providers } from "./providers";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return <Providers>{children}</Providers>;
}
