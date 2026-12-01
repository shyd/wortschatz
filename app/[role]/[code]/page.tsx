import { notFound } from "next/navigation";
import RoomView from "../../room";
export default async function Page({
  params,
}: {
  params: Promise<{ role: string; code: string }>;
}) {
  const { role, code } = await params;
  if (!["leitung", "k"].includes(role)) notFound();
  return <RoomView code={code.toUpperCase()} teacher={role === "leitung"} />;
}
