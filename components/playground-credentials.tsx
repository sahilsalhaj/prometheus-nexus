"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type Credentials = { key: string; models: string[] | null; model: string };
const CredentialsContext = createContext<{
  credentials: Credentials;
  setCredentials: (value: Credentials) => void;
} | null>(null);

export function PlaygroundCredentials({ children }: { children: ReactNode }) {
  const [credentials, setCredentials] = useState<Credentials>({ key: "", models: null, model: "" });
  return <CredentialsContext.Provider value={{ credentials, setCredentials }}>{children}</CredentialsContext.Provider>;
}

export function usePlaygroundCredentials() {
  const context = useContext(CredentialsContext);
  if (!context) throw new Error("Missing Playground credentials provider");
  return context;
}

