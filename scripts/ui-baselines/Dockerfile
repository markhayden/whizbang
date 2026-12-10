# The image `just ui-baselines` writes the new interface's screenshot baselines in
# (scripts/ui-baselines.sh): Ubuntu 22.04 on x86-64, as CI's job `e2e (ubuntu-22.04, ...)`
# runs, with what draws the page pinned to what that job uses. The plain Ubuntu 22.04 image,
# by digest, and not Playwright's own image: CI's runner draws with Google Chrome and the
# fonts Ubuntu installs beside it, and Playwright's image carries other fonts (FreeSans,
# among them) that Chrome takes for the glyphs the page's bundled fonts lack, such as the
# menu's triangle, so its pictures differed from CI's in those glyphs. With Ubuntu's DejaVu
# fonts beside Chrome's own dependencies, as on the runner, the seven baselines CI made came
# out byte for byte the same here (plan mU, task C1). Google Chrome at the
# version CI's Ubuntu runner reported (the Chrome tier's log line `e2e: Google Chrome
# <version>`), from Google's own archive of that version, checked against its hash, with the
# packages it depends on; Node at the version scripts/tool-versions.txt pins, checked
# against nodejs.org's hash; and the Rust toolchain of rust-toolchain.toml, for the fixture
# host. Playwright itself is the version ui-next/package-lock.json pins, installed by npm in
# the container, and drives the installed Chrome as CI does (`channel: "chrome"`).
FROM ubuntu:22.04@sha256:b682e31336cc8e0a73ed91ab32b7a95e32591c5ff09994490a20accf9b3600f9

ARG CHROME_VERSION=158.0.8127.88
ARG CHROME_SHA256=a656b2db00a8cb7f13a1d754f6aad91f84014906452c6dfb7f3ead93035da03b
ARG NODE_VERSION=26.13.1
ARG NODE_SHA256=5c063e46bab0fbc1c17cc445d7ff129cbdcd0471be6ed83b6ab864f8143bc864
ARG RUSTUP_VERSION=1.28.2
ARG RUSTUP_SHA256=20a06e644b0d9bd2fbdbfd52d42540bdde820ea7df86e92e533c073da0cdd43c
ARG RUST_TOOLCHAIN=1.99.1

ENV DEBIAN_FRONTEND=noninteractive \
    RUSTUP_HOME=/opt/rustup \
    PATH=/opt/node/bin:/opt/cargo/bin:$PATH

RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl xz-utils git build-essential jq procps fonts-dejavu-core; \
    curl -fsSL -o /tmp/chrome.deb "https://dl.google.com/linux/chrome/deb/pool/main/g/google-chrome-stable/google-chrome-stable_${CHROME_VERSION}-1_amd64.deb"; \
    echo "${CHROME_SHA256}  /tmp/chrome.deb" | sha256sum -c -; \
    apt-get install -y --no-install-recommends /tmp/chrome.deb; \
    rm -f /tmp/chrome.deb; \
    curl -fsSL -o /tmp/node.tar.xz "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz"; \
    echo "${NODE_SHA256}  /tmp/node.tar.xz" | sha256sum -c -; \
    mkdir -p /opt/node; \
    tar -xJf /tmp/node.tar.xz -C /opt/node --strip-components=1; \
    rm -f /tmp/node.tar.xz; \
    curl -fsSL -o /tmp/rustup-init "https://static.rust-lang.org/rustup/archive/${RUSTUP_VERSION}/x86_64-unknown-linux-gnu/rustup-init"; \
    echo "${RUSTUP_SHA256}  /tmp/rustup-init" | sha256sum -c -; \
    chmod +x /tmp/rustup-init; \
    CARGO_HOME=/opt/cargo /tmp/rustup-init -y --no-modify-path --profile minimal --default-toolchain "${RUST_TOOLCHAIN}" -c clippy -c rustfmt; \
    rm -f /tmp/rustup-init; \
    rm -rf /var/lib/apt/lists/*; \
    google-chrome --version; node --version
