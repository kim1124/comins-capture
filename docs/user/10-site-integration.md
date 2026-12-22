# Comins Site Integration

[한국어](../ko/10-site-integration.md) · [Documentation index](../README.md)

[Comins Brand](https://comins-website.vercel.app/en/) ·
[Capture introduction](https://comins-website.vercel.app/en/capture/) ·
[Capture site overview](https://comins-website.vercel.app/en/docs/capture/overview/)

The website is a separate repository and deployment. On 2026-12-13 its Capture
introduction and overview showed comins-capture@0.0.2 as a public npm package.
This confirms the displayed version only; it does not guarantee that the latest
repository guides are synchronized.

The implementation contract is maintained in docs/guide in this repository.
The numbered English references live in docs/user; Korean references in docs/ko
are generated from that contract. The documentation index connects both languages.

Website examples must use the package root capture/CaptureError/paperSize API.
Use crop, watermarks and exclusion only in examples that install 0.0.3 or later.
Do not advertise tiles, partial output or internal adapter imports.
Do not present an unpublished version as installable from npm.
After an approved release, align the module catalog, source snapshot, guides,
demo version and exact published artifact. Do not edit generated synchronization
files directly. Website modifications and deployment are separate approved work.
