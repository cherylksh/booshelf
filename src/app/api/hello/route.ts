import { GoogleGenerativeAI } from "@google/generative-ai"

export async function GET() {
  const apiKey = process.env.GEMINI_API_KEY
  const model = process.env.GEMINI_MODEL || "gemini-1.5-flash"

  if (!apiKey) {
    return new Response("API Key missing", { status: 500 })
  }

  const ai = new GoogleGenerativeAI(apiKey)
  const gemini = ai.getGenerativeModel({ model })

  try {
    const prompt = "say hello as a ghostly librarian in one sentence"
    const result = await gemini.generateContent(prompt)
    const response = await result.response
    const text = response.text()

    return Response.json({ message: text })
  } catch (error) {
    console.error("Gemini API error:", error)
    return new Response("Failed to get response", { status: 500 })
  }
}
