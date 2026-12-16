import { useEffect, useMemo } from 'react';

import * as THREE from 'three';

import { DataFormat, RenderFx, VolumeDimensions, VolumeSettings } from '../types';
import { createWireframeEdgePositions } from '../utils/clippingBox';
import { detectFormat, getMaxValueForFormat } from '../utils/volumeData';
import MarchingTetrahedraFx from './volume/MarchingTetrahedraFx';
import RaycastingFx from './volume/RaycastingFx';
import PseudoIsoSurfaceFx from './volume/PseudoIsoSurfaceFx';
import Basic3DTexture from './volume/Basic3DTexture';
import ColormapFx from './volume/ColormapFx';

export interface VolumetricRendererProps {
    /** Volume voxel buffer. `null` while loading. */
    volumeData: Uint8Array | Uint16Array | Uint32Array | Float32Array | null;
    volumeSettings: VolumeSettings;
    setSettings: React.Dispatch<React.SetStateAction<VolumeSettings>>;
    volumeDimensions?: VolumeDimensions;
    isSelected?: boolean;
}

/** Default iso-surface threshold value. */
export const DEFAULT_ISO_VALUE = 100;

/** Available volume render effects. */
export const RENDER_FX: RenderFx[] = [
    { name: 'Raycasting', Effect: RaycastingFx },
    { 
        name: 'pseudoIsoSurface', Effect: PseudoIsoSurfaceFx,
        hasIsoValue: true,
    },
    { name: 'Basic 3DTexture', Effect: Basic3DTexture },
    { name: 'Colormap', Effect: ColormapFx },
    {
        name: 'Marching Tetrahedra',
        Effect: MarchingTetrahedraFx,
        hasWireframe: true,
        hasIsoValue: true,
    },
];

/** Renders the active volume effect and clipping box wireframe. */
const VolumetricRenderer = ({
    volumeData,
    volumeSettings,
    setSettings,
    volumeDimensions,
    isSelected = false,
}: VolumetricRendererProps) => {
    const activeFx = volumeSettings.activeFx ?? 0;
    const wireframe = volumeSettings.wireframe ?? false;
    let isoValue = volumeSettings.isoValue ?? DEFAULT_ISO_VALUE;

    const { Effect } = RENDER_FX[activeFx] || RENDER_FX[0];
    const dims = volumeDimensions || volumeSettings.dimensions;
    const voxelCount = dims.x * dims.y * dims.z;

    const dataFormat = useMemo(() => {
        if (!volumeData) return 'uint8' as DataFormat;
        return detectFormat(volumeData);
    }, [volumeData]);

    const maxValue = useMemo(() => {
        return getMaxValueForFormat(dataFormat);
    }, [dataFormat]);

    const voxels = useMemo(() => {
        if (!volumeData) return null;

        // to calculate min and max values from data so for getting a baseiso Value 
        let volumeMin = Infinity;
        let volumeMax = -Infinity;

        // Normalize all data types to [0, 255] Uint8Array
        const normalized = new Uint8Array(voxelCount);
        for (let i = 0; i < volumeData.length && i < voxelCount; i++) {

            normalized[i] = Math.round((volumeData[i] / maxValue) * 255);

            const value_ = normalized[i];
            if(value_  < volumeMin)
                volumeMin = value_;
            
            if(value_  > volumeMax)
                volumeMax = value_;

        }

        // get baseIsoValue from min and max values
        isoValue = (volumeMin+volumeMax)/2;

        return normalized;
    }, [volumeData, voxelCount, maxValue]);

    const clippingGeometry = useMemo(() => {
        const positions = createWireframeEdgePositions(volumeSettings.faces);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        return geometry;
    }, [volumeSettings.faces]);

    useEffect(() => {

        setSettings(prevSettings=>({
            ...prevSettings,
            isoValue:isoValue,
            // // densityThreshold:0.0,
        }));

        return () => clippingGeometry.dispose();
    }, [clippingGeometry,isoValue,setSettings]);

    return (
        <>
            {voxels && (
                <Effect
                    voxels={voxels}
                    wireframe={wireframe}
                    isoValue={isoValue}
                    volumeSettings={volumeSettings}
                    volumeDimensions={dims}
                />
            )}
            {isSelected && volumeSettings.showClippingBox && (
                <lineSegments geometry={clippingGeometry} scale={0.5}>
                    <lineBasicMaterial color="#00e5ff" />
                </lineSegments>
            )}
        </>
    );
};

export default VolumetricRenderer;
