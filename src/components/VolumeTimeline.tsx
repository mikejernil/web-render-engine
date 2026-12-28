// Deep seek was used to Remaster this UI section
import { Dispatch, FC, SetStateAction, useEffect, useRef, useState } from 'react';

import {
    CaretRightOutlined,
    FastBackwardOutlined,
    FastForwardOutlined,
    MinusOutlined,
    PauseOutlined,
    PlusOutlined,
    SyncOutlined,
} from '@ant-design/icons';

import { VolumeSettings, VolumeTimelineSettings } from '../types';

export interface VolumeTimelineProps {
    settings: VolumeSettings;
    setSettings: Dispatch<SetStateAction<VolumeSettings>>;
    theme: 'light' | 'dark';
}

const PLAYBACK_FPS = 24;

const clampFrame = (frame: number, totalFrames: number) =>
    Math.min(Math.max(0, Math.round(frame)), totalFrames);

const formatFrame = (frame: number, totalFrames: number) =>
    String(frame).padStart(String(totalFrames).length, '0');

/** Playback, looping, frame stepping, editable frame input, and timeline scrubber. */
const VolumeTimeline: FC<VolumeTimelineProps> = ({ settings, setSettings, theme }) => {
    const { currentFrame, totalFrames, isPlaying, loop } = settings.timeline;
    const [draftFrame, setDraftFrame] = useState<string | null>(null);
    const skipBlurCommitRef = useRef(false);

    const updateTimeline = (
        updater: (prev: VolumeTimelineSettings) => Partial<VolumeTimelineSettings>,
    ) => {
        setSettings((prev) => ({
            ...prev,
            timeline: {
                ...prev.timeline,
                ...updater(prev.timeline),
            },
        }));
    };

    useEffect(() => {
        if (!isPlaying) return;

        const timer = window.setInterval(() => {
            setSettings((prev) => {
                const { currentFrame: frame, totalFrames: max, loop: shouldLoop } = prev.timeline;
                if (frame < max) {
                    return { ...prev, timeline: { ...prev.timeline, currentFrame: frame + 1 } };
                }
                if (shouldLoop) {
                    return { ...prev, timeline: { ...prev.timeline, currentFrame: 0 } };
                }
                return { ...prev, timeline: { ...prev.timeline, isPlaying: false } };
            });
        }, 1000 / PLAYBACK_FPS);

        return () => window.clearInterval(timer);
    }, [isPlaying, setSettings]);

    const handleTogglePlay = () => {
        updateTimeline((prev) => {
            if (!prev.isPlaying && prev.currentFrame >= prev.totalFrames) {
                return { currentFrame: 0, isPlaying: true };
            }
            return { isPlaying: !prev.isPlaying };
        });
    };

    const handleStep = (delta: number) => {
        setDraftFrame(null);
        updateTimeline((prev) => ({
            currentFrame: clampFrame(prev.currentFrame + delta, prev.totalFrames),
            isPlaying: false,
        }));
    };

    const commitDraftFrame = (raw: string) => {
        const parsed = Number.parseInt(raw, 10);
        if (!Number.isNaN(parsed)) {
            updateTimeline((prev) => ({
                currentFrame: clampFrame(parsed, prev.totalFrames),
                isPlaying: false,
            }));
        }
        setDraftFrame(null);
    };

    const btnBg =
        theme === 'dark'
            ? 'bg-white/10 hover:bg-white/20 text-white'
            : 'bg-black/10 hover:bg-black/20 text-black';
    const activeBtnBg =
        theme === 'dark'
            ? 'bg-white/30 text-white font-bold'
            : 'bg-black/25 text-black font-bold';
    const playBtnBg =
        theme === 'dark'
            ? isPlaying
                ? 'bg-white/35 hover:bg-white/40 text-white'
                : 'bg-white/25 hover:bg-white/35 text-white'
            : isPlaying
              ? 'bg-black/55 hover:bg-black/65 text-white'
              : 'bg-black/45 hover:bg-black/55 text-white';
    const framePillBg =
        theme === 'dark' ? 'bg-white/10 border-white/15' : 'bg-black/10 border-black/15';
    const frameInputBg =
        theme === 'dark' ? 'bg-white/15 text-white' : 'bg-black/10 text-black';

    return (
        <div className="space-y-2">
            <div className="font-semibold text-sm">Volume Timeline</div>

            {/* Play/Pause, Editable Frame Input, Frame Step (-/+), Loop */}
            <div className="flex items-center justify-between gap-1.5">
                <button
                    type="button"
                    onClick={handleTogglePlay}
                    title={isPlaying ? 'Pause' : 'Play'}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className={`w-9 h-8 flex items-center justify-center rounded-lg border-none outline-none focus:outline-none cursor-pointer transition shrink-0 ${playBtnBg}`}
                >
                    {isPlaying ? (
                        <PauseOutlined className="text-sm" />
                    ) : (
                        <CaretRightOutlined className="text-base" />
                    )}
                </button>

                <div
                    className={`flex items-center justify-center gap-1 px-1.5 h-8 rounded-lg border flex-1 min-w-0 ${framePillBg}`}
                >
                    <input
                        type="text"
                        inputMode="numeric"
                        aria-label="Current frame"
                        value={draftFrame ?? formatFrame(currentFrame, totalFrames)}
                        onFocus={(e) => {
                            updateTimeline(() => ({ isPlaying: false }));
                            setDraftFrame(formatFrame(currentFrame, totalFrames));
                            e.currentTarget.select();
                        }}
                        onChange={(e) => setDraftFrame(e.target.value.replace(/\D/g, ''))}
                        onBlur={(e) => {
                            if (skipBlurCommitRef.current) {
                                skipBlurCommitRef.current = false;
                                setDraftFrame(null);
                                return;
                            }
                            commitDraftFrame(e.currentTarget.value);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                commitDraftFrame(e.currentTarget.value);
                                e.currentTarget.blur();
                            } else if (e.key === 'Escape') {
                                skipBlurCommitRef.current = true;
                                setDraftFrame(null);
                                e.currentTarget.blur();
                            }
                        }}
                        className={`w-10 px-1 py-0.5 text-center font-mono font-semibold rounded border-none outline-none ${frameInputBg}`}
                    />
                    <span className="font-mono opacity-80 whitespace-nowrap">/ {totalFrames}</span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                    <button
                        type="button"
                        onClick={() => handleStep(-1)}
                        title="Previous frame"
                        aria-label="Previous frame"
                        className={`w-7 h-8 flex items-center justify-center rounded-lg border-none outline-none focus:outline-none cursor-pointer transition ${btnBg}`}
                    >
                        <MinusOutlined className="text-[11px]" />
                    </button>
                    <button
                        type="button"
                        onClick={() => handleStep(1)}
                        title="Next frame"
                        aria-label="Next frame"
                        className={`w-7 h-8 flex items-center justify-center rounded-lg border-none outline-none focus:outline-none cursor-pointer transition ${btnBg}`}
                    >
                        <PlusOutlined className="text-[11px]" />
                    </button>
                </div>

                <button
                    type="button"
                    onClick={() => updateTimeline((prev) => ({ loop: !prev.loop }))}
                    title={loop ? 'Loop: On' : 'Loop: Off'}
                    aria-label="Toggle loop"
                    aria-pressed={loop}
                    className={`w-8 h-8 flex items-center justify-center rounded-lg border-none outline-none focus:outline-none cursor-pointer transition shrink-0 ${
                        loop ? activeBtnBg : btnBg
                    }`}
                >
                    <SyncOutlined className="text-sm" />
                </button>
            </div>

            {/* Jump to Start, Timeline Scrubber, Jump to End */}
            <div className="flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => {
                        setDraftFrame(null);
                        updateTimeline(() => ({ currentFrame: 0 }));
                    }}
                    title="Jump to start"
                    aria-label="Jump to start"
                    className={`w-7 h-7 flex items-center justify-center rounded-lg border-none outline-none focus:outline-none cursor-pointer transition shrink-0 ${btnBg}`}
                >
                    <FastBackwardOutlined className="text-xs" />
                </button>

                <div className="flex-1 min-w-0 flex items-center">
                    <input
                        type="range"
                        min={0}
                        max={totalFrames}
                        step={1}
                        value={currentFrame}
                        onChange={(e) => {
                            setDraftFrame(null);
                            updateTimeline(() => ({ currentFrame: Number(e.target.value) }));
                        }}
                        aria-label="Timeline scrubber"
                        className="volume-slider"
                    />
                </div>

                <button
                    type="button"
                    onClick={() => {
                        setDraftFrame(null);
                        updateTimeline((prev) => ({
                            currentFrame: prev.totalFrames,
                            isPlaying: false,
                        }));
                    }}
                    title="Jump to end"
                    aria-label="Jump to end"
                    className={`w-7 h-7 flex items-center justify-center rounded-lg border-none outline-none focus:outline-none cursor-pointer transition shrink-0 ${btnBg}`}
                >
                    <FastForwardOutlined className="text-xs" />
                </button>
            </div>
        </div>
    );
};

export default VolumeTimeline;