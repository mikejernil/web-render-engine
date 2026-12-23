//import { NRRDLoader_ } from 'three/examples/jsm/loaders/NRRDLoader';


import { NRRDLoader } from 'three/examples/jsm/loaders/NRRDLoader';

import { DataFormat, VolumeDimensions } from '../types';
import { DIMENSION, VOXEL_COUNT } from './constants';


const MAX_UINT8_VALUE = 255;

export interface NrrdVolumeResult {
    url: string;
    dimensions: VolumeDimensions;
    dataFormat: DataFormat;
}

export const nrrdFilePathCheck = (path: string): boolean => {
    return path.toLowerCase().endsWith('.nrrd');
};

export const createVolumeDataFromNrrdFile = async (
    file: File
): Promise<NrrdVolumeResult> => {

    const buffer = await file.arrayBuffer();

    return createVolumeFromNrrdBuffer(buffer);
};


export const createVolumeFromNrrdUrl = async (
    url: string
): Promise<NrrdVolumeResult> => {

    const response = await fetch(url);

    if (!response.ok){
        console.log("Failed to lad NRRD File: ",response.statusText);
    }else
    {
        console.log(" NNRD file loaded successfully.");
    }

    const buffer = await response.arrayBuffer();

    return createVolumeFromNrrdBuffer(buffer);
};


export const createVolumeFromNrrdBuffer = async (
    buffer: ArrayBuffer
): Promise<NrrdVolumeResult> => {

    const loader = new NRRDLoader();
    const volume = loader.parse(buffer as unknown as string);

    const width = volume.xLength;
    const height = volume.yLength;
    const depth = volume.zLength;

    const sourceData = volume.data;

    if (sourceData.length !== width * height * depth)
    {
        console.log("NRRD voxel count does not match dimensions.");    
    }

    console.log(" width : ",width);
    console.log(" height : ",height);
    console.log(" depth : ",depth);

    let minValue = Infinity;
    let maxValue = -Infinity;

    for (let i = 0; i < sourceData.length; i++) {

        const value = sourceData[i];

        if (Number.isFinite(value)) {

            minValue = Math.min(minValue, value);
            maxValue = Math.max(maxValue, value);
        }
    }

    if (!Number.isFinite(minValue) ||
        !Number.isFinite(maxValue))
    {
            console.log("Invalid NRRD voxel data.");
    }

    const range = maxValue - minValue;
    
    console.log(" VOXEL_COUNT : ",VOXEL_COUNT);
    console.log(" range : ",range);

    const voxels = new Uint8Array(VOXEL_COUNT);

    // Convert NRRD volume into 256³ volume
    for (let z = 0; z < DIMENSION; z++) {

        const srcZ = Math.min(
            depth - 1,
            Math.floor((z / DIMENSION) * depth)
        );

        for (let y = 0; y < DIMENSION; y++) {

            const srcY = Math.min(
                height - 1,
                Math.floor((y / DIMENSION) * height)
            );

            for (let x = 0; x < DIMENSION; x++) {

                const srcX = Math.min(
                    width - 1,
                    Math.floor((x / DIMENSION) * width)
                );

                const srcIndex =
                    srcX +
                    srcY * width +
                    srcZ * width * height;

                const dstIndex =
                    x +
                    y * DIMENSION +
                    z * DIMENSION * DIMENSION;

                const value = sourceData[srcIndex];

                if (!Number.isFinite(value) || range === 0) {
                    voxels[dstIndex] = 0;
                }
                else {
                    const normalized =
                        (value - minValue) / range;

                    voxels[dstIndex] = Math.round(
                        normalized * MAX_UINT8_VALUE
                    );
                }
            }
        }
    }

    return {
        url: URL.createObjectURL(
            new Blob([voxels])
        ),

        dimensions: {
            x: DIMENSION,
            y: DIMENSION,
            z: DIMENSION
        },

        dataFormat: 'uint8'
    };
};





