#!/bin/sh
# Builds the 10 fps fixture: one recorded 320x180 frame per detector sample.
# Segments: name src from to [flip]
set -e
OUT=$1; shift
TMP=$(mktemp -d); n=0
while [ $# -gt 0 ]; do
  src=$1 from=$2 to=$3 flip=$4; shift 4
  for i in $(seq $from $to); do
    f=$(printf "%s/f%04d.jpg" $src $i)
    if [ "$flip" = flip ]; then ffmpeg -loglevel error -i $f -vf hflip $(printf "%s/%04d.jpg" $TMP $n); else cp $f $(printf "%s/%04d.jpg" $TMP $n); fi
    n=$((n+1))
  done
done
ffmpeg -loglevel error -y -framerate 10 -i $TMP/%04d.jpg -c:v libvpx -crf 4 -b:v 2M -g 1 -pix_fmt yuv420p $OUT
rm -r $TMP; echo "$n frames -> $OUT"
