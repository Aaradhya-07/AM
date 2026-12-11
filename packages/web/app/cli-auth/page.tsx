import type { Metadata } from "next";
import { SessionSurface } from "../components/session-surface";
import { CliAuthClient } from "./cli-auth-client";

export const metadata: Metadata = {
  title: "Authorize CLI Session · AnvilMark",
};

export default async function CliAuthPage({
  searchParams,
}: {
  searchParams: Promise<{
    port?: string | string[];
    state?: string | string[];
    machine?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const rawPort = typeof params.port === "string" ? Number(params.port) : NaN;
  const port =
    Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65535
      ? rawPort
      : null;
  const state =
    typeof params.state === "string" ? params.state.slice(0, 128) : null;
  const machine =
    typeof params.machine === "string" ? params.machine.slice(0, 120) : null;

  return (
    <SessionSurface>
      <CliAuthClient port={port} state={state} machine={machine} />
    </SessionSurface>
  );
}
