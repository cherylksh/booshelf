import type { Metadata } from "next"
import { Courier_Prime, Inter, Lora } from "next/font/google"
import "./globals.css"

const inter = Inter({ subsets: ["latin"] })
const lora = Lora({ subsets: ["latin"], variable: "--font-lora" })
const courier = Courier_Prime({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-courier" })

export const metadata: Metadata = {
  title: "Booshelf - Ghost Librarian",
  description: "Ask the ghost librarian anything",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className={`${inter.className} ${lora.variable} ${courier.variable}`}>{children}</body>
    </html>
  )
}
