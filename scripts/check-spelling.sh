#!/bin/bash

directorios=("./data/songs/0-General" "./data/songs/1-Oración" "./data/songs/2-Dios_mío_y_todas_mis_cosas" "./data/songs/3-Qué_noche_tan_grande" "./data/songs/4-Te_llena_de_vida")


for dir in "${directorios[@]}"; do
    for file in $dir/*.dat; do
        echo "revisando $dir/$file"
        aspell check "$file"
    done
done