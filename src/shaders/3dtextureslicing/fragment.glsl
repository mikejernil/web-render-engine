
precision highp float;
precision highp sampler3D;

in vec3 oTexCoords;

uniform sampler3D uVolumeTexture;
uniform vec3 u_clipMin;
uniform vec3 u_clipMax;

layout(location = 0) out vec4 FragColor;
void main()
{
    FragColor = texture(uVolumeTexture,oTexCoords).rrrr;

    vec3 dataPosition = oTexCoords;
    bool isClipped = dot(sign(dataPosition - u_clipMin), sign(u_clipMax - dataPosition)) < 3.0;
    
    if (isClipped)
        discard;

}

