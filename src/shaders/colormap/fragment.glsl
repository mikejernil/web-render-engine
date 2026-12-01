

precision highp float;
precision highp sampler3D;

in vec3 oTexCoords;

uniform sampler3D uVolumeTexture;
uniform sampler2D u_LevelOfDetail;
uniform vec3 u_clipMin;
uniform vec3 u_clipMax;


layout(location = 0) out vec4 FragColor;
void main()
{
    float fIntensity = texture(uVolumeTexture,oTexCoords).r;
    FragColor = texture(u_LevelOfDetail,vec2(fIntensity,0.5));

    vec3 dataPosition = oTexCoords;
    bool isClipped = dot(sign(dataPosition - u_clipMin), sign(u_clipMax - dataPosition)) < 3.0;
    if (isClipped)
        discard;
        
}

