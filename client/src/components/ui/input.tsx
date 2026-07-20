import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  // Numeric inputs get a numeric mobile keypad; native spinner arrows are
  // stripped globally in globals.css for a cleaner, modern look.
  const inputMode = props.inputMode ?? (type === "number" ? "numeric" : undefined)
  return (
    <input
      type={type}
      inputMode={inputMode}
      data-slot="input"
      className={cn(
        "file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground bg-white dark:bg-input/30 border-input flex h-10 w-full min-w-0 rounded-lg border px-3.5 py-2 text-base shadow-sm transition-[color,box-shadow,border-color] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        // No focus ring/border on inputs (per design): rely on the caret and a
        // faint hover for affordance; error state still shows a red border.
        "hover:border-ring/40",
        "aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  )
}

export { Input }
