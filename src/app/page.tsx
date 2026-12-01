"use client"

import { useState } from "react"

export default function HomePage() {
  const [response, setResponse] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const handleAskLibrarian = async () => {
    setIsLoading(true)
    setResponse(null)
    try {
      const res = await fetch("/api/hello")
      const data = await res.json()
      setResponse(data.message)
    } catch (error) {
      console.error("Error:", error)
      setResponse("Failed to get a response from the librarian.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-24">
      <main className="flex flex-col items-center justify-center gap-8">
        <h1 className="text-4xl font-bold tracking-tight">
          Welcome to Booshelf
        </h1>
        <p className="text-gray-500 dark:text-gray-400">
          Ask the ghost librarian for a greeting
        </p>
        <button
          onClick={handleAskLibrarian}
          disabled={isLoading}
          className="rounded-md bg-indigo-600 px-6 py-3 text-lg font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLoading ? "Asking..." : "Ask the ghost librarian"}
        </button>
        {response && (
          <div className="mt-8 rounded-lg bg-gray-100 p-6 dark:bg-gray-800">
            <p className="text-xl italic text-gray-700 dark:text-gray-300">
              "{response}"
            </p>
          </div>
        )}
      </main>
    </div>
  )
}
