"use client";
import { createContext } from "react";
export const SignOutContext = createContext<(() => Promise<void>) | null>(null);
