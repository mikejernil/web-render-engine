import { FC } from 'react';

import { DeleteOutlined, RedoOutlined, UndoOutlined } from '@ant-design/icons';

import { useTheme } from '../context/ThemeContext';
import { Model } from '../types';

interface HierarchyProps {
    models: Model[];
    selectedModelIndex: number | null;
    onSelectModel: (index: number | null) => void;
    onDeleteModel: (id: string) => void;
    onToggleScale: (index: number) => void;
}

const Hierarchy: FC<HierarchyProps> = ({
    models,
    selectedModelIndex,
    onSelectModel,
    onDeleteModel,
    onToggleScale,
}) => {
    const { theme } = useTheme();

    const handleToggleScale = (index: number, e: React.MouseEvent) => {
        e.stopPropagation();
        onToggleScale(index);
    };

    return (
        <div
            className={`${
                theme === 'dark'
                    ? 'bg-neutral-900/75 text-white border-white/10'
                    : 'bg-black/15 text-black border-black/10'
            } p-2 gap-2 flex flex-col rounded-md backdrop-blur-md select-none w-72 border overflow-y-auto`}
        >
            <div className={`text-base font-semibold text-center`}>Hierarchy</div>

            <div className={`overflow-y-auto`}>
                {models.length === 0 ? (
                    <div
                        className={`py-2 text-center text-sm ${
                            theme === 'dark' ? 'text-white/50' : 'text-black/50'
                        }`}
                    >
                        No models loaded
                    </div>
                ) : (
                    <div className="space-y-1">
                        {models.map((model, index) => (
                            <div key={model.id}>
                                <div
                                    className={`p-2 rounded-md cursor-pointer select-none transition-colors flex items-center justify-between ${
                                        selectedModelIndex === index
                                            ? theme === 'dark'
                                                ? 'bg-white/20'
                                                : 'bg-black/20'
                                            : theme === 'dark'
                                              ? 'hover:bg-white/10'
                                              : 'hover:bg-black/10'
                                    }`}
                                    onClick={() => onSelectModel(index)}
                                >
                                    <span className="flex-1 truncate">{model.name}</span>
                                    <div className="flex gap-1 ml-2 flex-shrink-0">
                                        {(model.type === 'obj' || model.type === 'fbx') && (
                                            <button
                                                type="button"
                                                onClick={(e) => handleToggleScale(index, e)}
                                                className={`outline-none border-none bg-transparent p-1 transition-all opacity-50 hover:opacity-100 hover:scale-110 focus:outline-none ${
                                                    theme === 'dark' ? 'text-white' : 'text-black'
                                                }`}
                                                title={model.useOriginalScale ? 'Apply auto-scale' : 'Use original size'}
                                            >
                                                {model.useOriginalScale ? (
                                                    <UndoOutlined className="text-lg" />
                                                ) : (
                                                    <RedoOutlined className="text-lg" />
                                                )}
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onDeleteModel(model.id);
                                            }}
                                            className={`outline-none border-none bg-transparent p-1 transition-all opacity-50 hover:opacity-100 hover:scale-110 focus:outline-none ${
                                                theme === 'dark' ? 'text-white' : 'text-black'
                                            }`}
                                            title="Delete model"
                                        >
                                            <DeleteOutlined className="text-base" />
                                        </button>
                                    </div>
                                </div>
                                {index < models.length - 1 && (
                                    <div
                                        className={`h-[1px] my-1 ${
                                            theme === 'dark' ? 'bg-white/10' : 'bg-black/10'
                                        }`}
                                    />
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default Hierarchy;
