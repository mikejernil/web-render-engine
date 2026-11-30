import { useEffect, useMemo } from 'react';

import * as THREE from 'three';

import marchingTetrahedraFragment from '../../shaders/volume/marchingTetrahedraFragment.glsl';
import marchingTetrahedraVertex from '../../shaders/volume/marchingTetrahedraVertex.glsl';
import { RenderFxProps } from '../../types';
import { marchTetrahedra } from '../../utils/marchTetrahedra';
import { useFrame } from '@react-three/fiber';

/** Draws the volume's iso-surface as a marching tetrahedra mesh. */
const MarchingTetrahedraFx = ({ voxels,volumeSettings, wireframe = false, isoValue = 100 }: RenderFxProps) => {
    const surface = useMemo(() => {
        const { positions, normals } = marchTetrahedra(voxels, isoValue);
        return new THREE.BufferGeometry()
            .setAttribute('position', new THREE.BufferAttribute(positions, 3))
            .setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    }, [voxels, isoValue]);

    const uniforms = useMemo(
        ()=>(
            {
                u_clippingPlane1:{value:new THREE.Vector4()},
                u_clippingPlane2:{value:new THREE.Vector4()},
                u_clippingPlane3:{value:new THREE.Vector4()},
                u_clippingPlane4:{value:new THREE.Vector4()},
                u_clippingPlane5:{value:new THREE.Vector4()},
                u_clippingPlane6:{value:new THREE.Vector4()},
            }),
            []
    );

    // Cleanup geometry on unmount or update
    useEffect(() => () => surface.dispose(), [surface]);

    useFrame(()=>
    {
        if(volumeSettings)
        {
            uniforms.u_clippingPlane1.value.set(0.0,0.0,-1.0,volumeSettings.faces.zPlusFrontFace);
            uniforms.u_clippingPlane2.value.set(0.0,0.0,1.0,-volumeSettings.faces.zMinusBackFace);
            uniforms.u_clippingPlane3.value.set(-1.0,0.0,0.0,volumeSettings.faces.xPlusSideFace);
            uniforms.u_clippingPlane4.value.set(1.0,0.0,0.0,-volumeSettings.faces.xMinusSideFace);
            uniforms.u_clippingPlane5.value.set(0.0,-1.0,0.0,volumeSettings.faces.yPlusTopFace);
            uniforms.u_clippingPlane6.value.set(0.0,1.0,0.0,-volumeSettings.faces.yMinusBottomFace);
        }
    }
    );

    return (
        <mesh geometry={surface}>
            {/* triangle winding isn't consistent, so draw both faces */}
            <shaderMaterial
                vertexShader={marchingTetrahedraVertex}
                fragmentShader={marchingTetrahedraFragment}
                uniforms={uniforms}
                glslVersion={THREE.GLSL3}
                side={THREE.DoubleSide}
                wireframe={wireframe}
            />
        </mesh>
    );
};

export default MarchingTetrahedraFx;
