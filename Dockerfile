FROM docker.io/library/node@sha256:12f54cafa58d0e96554ae05871e29663ff7241836377dc9a7916449b8adb062c
COPY mount.cjs /opt/shimon/mount.cjs
COPY site/ /opt/shimon/site/
ENV NODE_OPTIONS=--require=/opt/shimon/mount.cjs
