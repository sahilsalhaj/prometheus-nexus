import { Flame } from "lucide-react";

export function Brand({ compact = false }: { compact?: boolean }) {
  return <div className="brand">
    <span className="brand-mark"><Flame size={21} strokeWidth={2.15} /></span>
    {!compact && <div className="brand-title">Prometheus<span>AI SERVER</span></div>}
  </div>;
}

