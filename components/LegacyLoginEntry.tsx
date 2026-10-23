"use client";
import dynamic from "next/dynamic";
const LegacyLogin = dynamic(() => import("./LegacyLogin"));
// The rollback provider's browser SDK is loaded only when that provider is selected.
export default function LegacyLoginEntry() { return <LegacyLogin />; }
