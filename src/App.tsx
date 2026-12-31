import { useEffect, useRef, useState } from 'react';
import { createXRStore } from '@react-three/xr';

import {
    CloudUploadOutlined,
    PlusCircleOutlined,
    UploadOutlined,
} from '@ant-design/icons';

import ClippingBoxUI from './components/ClippingBoxUI';
import Hierarchy from './components/Hierarchy';
import SampleSelector from './components/SampleSelector';
import Screenshot from './components/Screenshot';
import Socials from './components/Socials';
import ThemeSwitch from './components/ThemeSwitch';
import Viewer from './components/Viewer';
import XrModeToggle, { XrMode } from './components/XrModeToggle';

import { INITIAL_VOLUME_SETTINGS } from './utils/clippingBox';
import {
    createVolumeFromDicomFiles,
    createVolumeFromDicomUrl,
    isDicomFilePath,
    isDicomResource,
} from './utils/dicomLoader';
import {
    createVolumeFromVdbFile,
    createVolumeFromVdbUrl,
    isVdbFile,
} from './utils/vdbLoader';

import { useTheme } from './context/ThemeContext';
import { DataFormat, Model, ModelType, SampleModel, VolumeDimensions, VolumeSettings } from './types';

// Resolve model type from file extension
const getModelType = (path: string): ModelType | null => {
    const lower = path.toLowerCase();
    if (lower.endsWith('.splat')) return 'splat';
    if (lower.endsWith('.fbx')) return 'fbx';
    if (lower.endsWith('.obj')) return 'obj';
    if (lower.endsWith('.glb') || lower.endsWith('.gltf')) return 'glb';
    if (lower.endsWith('.raw') || lower.endsWith('.vol') || isDicomResource(lower) || isVdbFile(lower)) {
        return 'volume';
    }
    return null;
};

const xrStore = createXRStore();

const toXrMode = (sessionMode: string | null | undefined): XrMode => {
    if (sessionMode === 'immersive-vr') return 'vr';
    if (sessionMode === 'immersive-ar') return 'ar';
    return '3d';
};

function App() {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [showSamples, setShowSamples] = useState(false);
    const [url, setUrl] = useState('');
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [models, setModels] = useState<Model[]>([]);
    const [selectedModelIndex, setSelectedModelIndex] = useState<number | null>(null);
    const [volumeSettings, setVolumeSettings] = useState<VolumeSettings>(INITIAL_VOLUME_SETTINGS);

    const addModel = (newModel: Model) => {
        const modelWithId = {
            ...newModel,
            id: `model_${Date.now()}_${Math.random()}`,
        };
        const updatedModels = [...models, modelWithId];
        setModels(updatedModels);
        setSelectedModelIndex(updatedModels.length - 1);
    };

    /** Syncs volume settings and appends a parsed DICOM or VDB volume. */
    const addLoadedVolumeModel = (
        name: string,
        volume: { url: string; dimensions: VolumeDimensions; dataFormat: DataFormat },
    ) => {
        setVolumeSettings((prev) => ({
            ...prev,
            dimensions: volume.dimensions,
            dataFormat: volume.dataFormat,
        }));

        addModel({
            id: '',
            url: volume.url,
            name,
            type: 'volume',
            volumeDimensions: volume.dimensions,
            volumeDataFormat: volume.dataFormat,
        });
    };

    const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const uploadedFiles = Array.from(event.target.files ?? []);
        if (uploadedFiles.length === 0) return;

        const dicomFiles = uploadedFiles.filter((file) => isDicomFilePath(file.name));
        if (dicomFiles.length > 0) {
            try {
                const dicomVolume = await createVolumeFromDicomFiles(dicomFiles);
                const displayName =
                    dicomFiles.length > 1
                        ? `${dicomFiles[0].name} (${dicomFiles.length} slices)`
                        : dicomFiles[0].name;
                addLoadedVolumeModel(displayName, dicomVolume);
            } catch (error) {
                console.error('Failed to parse DICOM files:', error);
                alert('Failed to parse DICOM file(s)');
            }
            return;
        }

        // Parse local .vdb files before falling through to generic file loading.
        const file = uploadedFiles[0];
        if (isVdbFile(file.name)) {
            try {
                const vdbVolume = await createVolumeFromVdbFile(file);
                addLoadedVolumeModel(file.name, vdbVolume);
            } catch (error) {
                console.error('Failed to parse VDB file:', error);
                alert('Failed to parse VDB file');
            }
            return;
        }

        const type = getModelType(file.name);
        if (!type) return alert('Unsupported file format');

        addModel({
            url: URL.createObjectURL(file),
            name: file.name,
            type,
            ...(type === 'volume' && {
                volumeDimensions: volumeSettings.dimensions,
                volumeDataFormat: volumeSettings.dataFormat,
            }),
        } as Model);
    };

    const handleLoadUrl = async () => {
        if (!url) return;

        let pathname = url;
        try {
            pathname = new URL(url, window.location.href).pathname;
        } catch (error) {
            console.error('Could not parse model URL, using it as-is:', url, error);
        }

        const type = getModelType(url) ?? getModelType(pathname);
        if (!type) return alert('Unsupported URL file format');

        const modelName = pathname.split('/').pop() ?? 'Model';

        if (isDicomResource(url) || isDicomResource(pathname)) {
            try {
                const dicomVolume = await createVolumeFromDicomUrl(url);
                addLoadedVolumeModel(modelName, dicomVolume);
            } catch (error) {
                console.error('Failed to load DICOM URL:', error);
                alert('Failed to load DICOM from URL');
            }
            return;
        }

         // Convert remote .vdb files into a dense volume before adding the model.
        if (isVdbFile(pathname)) {
            try {
                const vdbVolume = await createVolumeFromVdbUrl(url);
                addLoadedVolumeModel(modelName, vdbVolume);
            } catch (error) {
                console.error('Failed to load VDB URL:', error);
                alert('Failed to load VDB from URL');
            }
            return;
        }

        addModel({
            url,
            name: modelName,
            type,
            ...(type === 'volume' && {
                volumeDimensions: volumeSettings.dimensions,
                volumeDataFormat: volumeSettings.dataFormat,
            }),
        } as Model);
    };

    const handleSelectSample = async (sample: SampleModel) => {
        const modelUrl = sample.createUrl ? sample.createUrl() : sample.url;
        if (!modelUrl) return;

        if (isDicomResource(modelUrl)) {
            try {
                const dicomVolume = await createVolumeFromDicomUrl(modelUrl);
                addLoadedVolumeModel(sample.name, dicomVolume);
            } catch (error) {
                console.error('Failed to load sample DICOM:', error);
                alert('Failed to load sample DICOM');
            }
            return;
        }

        if (sample.type === 'volume') {
            setVolumeSettings((prev) => ({
                ...prev,
                dimensions: sample.volumeDimensions ?? prev.dimensions,
                dataFormat: sample.volumeDataFormat ?? prev.dataFormat,
            }));
        }

        addModel({
            url: modelUrl,
            name: sample.name,
            type: sample.type,
            ...(sample.type === 'volume' && {
                volumeDimensions: sample.volumeDimensions ?? volumeSettings.dimensions,
                volumeDataFormat: sample.volumeDataFormat ?? volumeSettings.dataFormat,
            }),
        } as Model);
    };

    const handleDeleteModel = (id: string) => {
        const index = models.findIndex((m) => m.id === id);
        if (index === -1) return;

        const updatedModels = models.filter((_, i) => i !== index);
        setModels(updatedModels);
        if (selectedModelIndex === index) {
            setSelectedModelIndex(updatedModels.length > 0 ? 0 : null);
        } else if (selectedModelIndex !== null && selectedModelIndex > index) {
            setSelectedModelIndex(selectedModelIndex - 1);
        }
    };

    const handleToggleScale = (index: number) => {
        const updatedModels = [...models];
        updatedModels[index].useOriginalScale = !updatedModels[index].useOriginalScale;
        setModels(updatedModels);
    };

   const { theme } = useTheme();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [xrMode, setXrMode] = useState<XrMode>('3d');
    const isSwitchingXrRef = useRef(false);

    useEffect(() => {
        setXrMode(toXrMode(xrStore.getState().mode));
        return xrStore.subscribe((state) => {
            setXrMode(toXrMode(state.mode));
        });
    }, []);

    const handleXrModeChange = async (selectedMode: XrMode) => {
        if (isSwitchingXrRef.current) return;
        const nextMode: XrMode = selectedMode === xrMode ? '3d' : selectedMode;
        const activeSession = xrStore.getState().session;

        isSwitchingXrRef.current = true;
        try {
            if (nextMode === '3d') {
                await activeSession?.end();
                return;
            }

            if (!navigator.xr) {
                alert(`${nextMode.toUpperCase()} requires a WebXR browser over HTTPS.`);
                return;
            }

            if (activeSession) {
                await activeSession.end();
            }

            const session =
                nextMode === 'vr' ? await xrStore.enterVR() : await xrStore.enterAR();

            if (!session) {
                alert(`${nextMode.toUpperCase()} is not supported on this device.`);
            }
        } catch (error) {
            console.error(`Failed to start ${nextMode.toUpperCase()} mode:`, error);
            alert(`Failed to start ${nextMode.toUpperCase()} mode.`);
        } finally {
            isSwitchingXrRef.current = false;
        }
    };

    const selectedModel = selectedModelIndex !== null ? models[selectedModelIndex] : null;
    const isVolumeFocused = selectedModel?.type === 'volume';

    const panelBg =
        theme === 'dark'
            ? 'bg-neutral-900/75 text-white border-white/10'
            : 'bg-black/15 text-black border-black/10';
    const buttonBg =
        theme === 'dark'
            ? 'bg-white/15 hover:bg-white/25 text-white'
            : 'bg-black/15 hover:bg-black/25 text-black';
    const inputStyle =
        theme === 'dark'
            ? 'bg-white/15 placeholder:text-white/50 border-white/15 text-white'
            : 'bg-black/20 placeholder:text-black/50 border-black/20 text-black';

    return (
        <>
            <div className="flex flex-col gap-2 fixed top-2 left-2 z-10 w-72" style={{ maxHeight: 'calc(100vh - 82px)' }}>
                <div
                    className={`text-3xl font-bold select-none flex-shrink-0 ${
                        theme === 'dark' ? 'text-white' : 'text-black'
                    }`}
                >
                    Web Render Engine
                </div>

                <div
                    className={`p-2.5 gap-2 flex items-center justify-center rounded-lg border backdrop-blur-md cursor-pointer select-none flex-shrink-0 ${panelBg}`}
                    onClick={() => setIsMenuOpen(!isMenuOpen)}
                >
                    <PlusCircleOutlined />
                    <span>{isMenuOpen ? 'Close' : 'Load model'}</span>
                </div>

                {isMenuOpen && (
                    <div
                        className={`p-3 rounded-xl border backdrop-blur-xl flex flex-col gap-2 flex-shrink-0 ${panelBg}`}
                        style={{ maxHeight: 'calc(100vh - 240px)' }}
                    >
                        <div className="flex gap-2 w-full">
                            <div
                                className={`flex-1 h-10 gap-2 flex items-center justify-center rounded-lg cursor-pointer select-none transition ${buttonBg}`}
                                onClick={() => setShowSamples(!showSamples)}
                            >
                                <UploadOutlined />
                                <span>Sample Files</span>
                            </div>
                            <div
                                className={`flex-1 h-10 gap-2 flex items-center justify-center rounded-lg cursor-pointer select-none transition ${buttonBg}`}
                                onClick={() => fileInputRef.current?.click()}
                            >
                                <span>Browse...</span>
                            </div>
                        </div>

                        <div className={`py-1 text-center text-sm ${theme === 'dark' ? 'text-white/60' : 'text-black/60'}`}>
                            {models.length > 0 ? `${models.length} files selected.` : 'No files selected'}
                        </div>

                        <div className="overflow-y-auto min-h-0">
                            {showSamples && (
                                <SampleSelector theme={theme} onSelectSample={handleSelectSample} />
                            )}
                        </div>

                        <input
                            ref={fileInputRef}
                            className={`w-full block text-sm file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:cursor-pointer hidden ${
                                theme === 'dark'
                                    ? 'file:bg-white/25 file:text-white text-white/75'
                                    : 'file:bg-black/25 file:text-black/80 text-black/75'
                            }`}
                            type="file"
                            multiple
                            accept=".splat,.fbx,.obj,.glb,.gltf,.raw,.vol,.dcm,.dicom,.vdb"
                            onChange={handleFileUpload}
                        />

                        <div className="flex gap-2 w-full items-center flex-shrink-0 -mt-2">
                            <input
                                className={`px-3.5 py-2 rounded-lg border border-solid outline-none ${inputStyle}`}
                                placeholder="Place Url..."
                                value={url}
                                onChange={(e) => setUrl(e.target.value)}
                                onKeyPress={(e) => e.key === 'Enter' && handleLoadUrl()}
                                style={{ minWidth: '0' }}
                            />
                            <div
                                className={`w-10 h-10 flex items-center justify-center rounded-lg cursor-pointer select-none transition flex-shrink-0 ${buttonBg}`}
                                onClick={handleLoadUrl}
                                title="Load URL"
                            >
                                <CloudUploadOutlined />
                            </div>
                        </div>
                    </div>
                )}

                <Hierarchy
                    models={models}
                    selectedModelIndex={selectedModelIndex}
                    onSelectModel={setSelectedModelIndex}
                    onDeleteModel={handleDeleteModel}
                    onToggleScale={handleToggleScale}
                />
            </div>

            <div className="fixed top-2 right-2 z-10 flex items-center gap-2">
                <XrModeToggle
                    xrMode={xrMode}
                    onChangeMode={handleXrModeChange}
                    theme={theme}
                />
                <ThemeSwitch />
                <Screenshot canvasRef={canvasRef} theme={theme} />
            </div>

            {isVolumeFocused && (
                <ClippingBoxUI
                    settings={volumeSettings}
                    setSettings={setVolumeSettings}
                    theme={theme}
                />
            )}

            <Viewer
                models={models}
                canvasRef={canvasRef}
                volumeSettings={volumeSettings}
                selectedModelIndex={selectedModelIndex}
                onSelectModel={setSelectedModelIndex}
                xrStore={xrStore}
                xrMode={xrMode}
            />
            <Socials />
        </>
    );
}

export default App;