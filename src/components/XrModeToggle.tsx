import React from 'react';

export type XrMode = '3d' | 'vr' | 'ar';

interface XrModeToggleProps {
    xrMode: XrMode;
    onChangeMode: (mode: XrMode) => void;
    theme: 'light' | 'dark';
}

const XR_OPTIONS: Array<{ value: XrMode; label: string; title: string }> = [
    { value: '3d', label: '3D', title: 'Standard 3D view' },
    { value: 'vr', label: 'VR', title: 'Enter or exit VR mode' },
    { value: 'ar', label: 'AR', title: 'Enter or exit AR mode' },
];

const XrModeToggle: React.FC<XrModeToggleProps> = ({ xrMode, onChangeMode, theme }) => {
    const containerStyle =
        theme === 'dark'
            ? 'bg-white/10 text-white border-white/10'
            : 'bg-black/10 text-black border-black/10';

    const activeStyle =
        theme === 'dark'
            ? 'bg-white/30 text-white font-semibold'
            : 'bg-black/25 text-black font-semibold';

    const inactiveStyle =
        theme === 'dark'
            ? 'text-white/75 hover:bg-white/15'
            : 'text-black/75 hover:bg-black/15';

    return (
        <div
            className={`flex items-center gap-1 p-1 rounded-md border backdrop-blur-md select-none ${containerStyle}`}
            role="group"
            aria-label="View mode"
        >
            {XR_OPTIONS.map(({ value, label, title }) => {
                const isActive = xrMode === value;
                return (
                    <button
                        key={value}
                        type="button"
                        title={title}
                        aria-pressed={isActive}
                        onClick={() => onChangeMode(value)}
                        className={`px-2.5 py-1 text-sm rounded border-none outline-none focus:outline-none cursor-pointer transition ${
                            isActive ? activeStyle : inactiveStyle
                        }`}
                    >
                        {label}
                    </button>
                );
            })}
        </div>
    );
};

export default XrModeToggle;