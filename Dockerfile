# File: Dockerfile
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive

# OpenJDK 21 (required by Capacitor 8 / Android Gradle Plugin 8.13+) + ADB tools
RUN apt-get update && apt-get install -y \
    curl \
    wget \
    unzip \
    git \
    openjdk-21-jdk \
    xz-utils \
    usbutils \
    android-tools-adb \
    && rm -rf /var/lib/apt/lists/*

# Node.js 24 LTS
ENV NODE_VERSION=24.11.0
RUN curl -fsSL https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz | tar -xJ -C /usr/local --strip-components=1

# Android SDK & Gradle environment
ENV ANDROID_HOME=/opt/android-sdk
ENV JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
ENV GRADLE_USER_HOME=/root/.gradle
ENV PATH=${PATH}:${ANDROID_HOME}/cmdline-tools/latest/bin:${ANDROID_HOME}/platform-tools

# Android Command Line Tools
RUN mkdir -p ${ANDROID_HOME}/cmdline-tools \
    && wget -q https://dl.google.com/android/repository/commandlinetools-linux-15859902_latest.zip -O android_tools.zip \
    && unzip -q android_tools.zip -d ${ANDROID_HOME}/cmdline-tools \
    && mv ${ANDROID_HOME}/cmdline-tools/cmdline-tools ${ANDROID_HOME}/cmdline-tools/latest \
    && rm android_tools.zip

# Accept licenses and install SDK Platform 36 + Build-Tools
RUN yes | sdkmanager --licenses \
    && sdkmanager \
        "platform-tools" \
        "platforms;android-36" \
        "build-tools;35.0.0" \
        "build-tools;36.0.0" \
    && chmod -R 777 ${ANDROID_HOME}

# Pre-bake Gradle 8.14.3 (Capacitor 8 default)
ENV GRADLE_VERSION=8.14.3
RUN mkdir -p /opt/gradle-dist \
    && wget -q https://services.gradle.org/distributions/gradle-${GRADLE_VERSION}-all.zip -O /opt/gradle-dist/gradle-${GRADLE_VERSION}-all.zip

WORKDIR /app
