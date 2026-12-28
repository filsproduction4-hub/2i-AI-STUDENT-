import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  NotebookPen,
  PenTool,
} from 'lucide-react';
import { ROADMAP_MODULES, type ModuleRoadmapInfo } from '../config/brand';

interface ComingSoonViewProps {
  moduleId: ModuleRoadmapInfo['id'];
  onBackToChat: () => void;
  onStartPrompt: (prompt: string) => void;
}

const MODULE_ICONS: Record<ModuleRoadmapInfo['id'], typeof BookOpen> = {
  courses: BookOpen,
  revisions: NotebookPen,
  exercises: PenTool,
  assessments: ClipboardCheck,
};

export function ComingSoonView({
  moduleId,
  onBackToChat,
  onStartPrompt,
}: ComingSoonViewProps) {
  const info = ROADMAP_MODULES[moduleId];
  const Icon = MODULE_ICONS[moduleId];

  return (
    <div className="scrollbar-navy flex-1 overflow-y-auto px-4 py-7 sm:px-8 sm:py-12">
      <div className="animate-fade-rise mx-auto max-w-2xl">
        <button
          type="button"
          onClick={onBackToChat}
          className="mb-6 inline-flex min-h-[40px] items-center gap-2 rounded-lg px-2 text-sm text-[#9FB3D1] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Retour à la conversation</span>
        </button>

        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#FFD700]/25 bg-[#0B2348] text-[#FFD700]">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#FFD700]">{info.subtitle}</p>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {info.title}
            </h1>
          </div>
        </div>

        <p className="mt-5 text-[15px] leading-relaxed text-[#C3D1E6] sm:text-base">
          {info.description}
        </p>

        <div className="mt-8 rounded-2xl border border-white/[0.09] bg-[#0B2348]/70 p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-white">Ce qui est prévu</h2>
          <ul className="mt-3.5 space-y-2.5 text-sm leading-relaxed text-[#C3D1E6]">
            {info.plannedFeatures.map((feature, index) => (
              <li key={feature} className="flex items-baseline gap-3">
                <span className="font-mono text-xs font-medium text-[#FFD700] tabular-nums">
                  0{index + 1}.
                </span>
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => onStartPrompt(info.starterPrompt)}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#FFD700] px-5 py-3 text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span>{info.starterButtonLabel}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onBackToChat}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-white/[0.12] px-5 py-3 text-sm font-medium text-[#C3D1E6] transition-colors hover:bg-[#0B2348] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
          >
            Poser une autre question
          </button>
        </div>
      </div>
    </div>
  );
}
