import { Skeleton } from "@/components/ui";

export default function Loading() {
  return <main className="loading-screen"><Skeleton lines={5} /><p>Загрузка RehabBridge…</p></main>;
}
