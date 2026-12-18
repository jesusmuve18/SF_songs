#!/bin/bash

directorios=("./data/songs/General" "./data/songs/Oración" "./data/songs/Dios_mío_y_todas_mis_cosas" "./data/songs/Qué_noche_tan_grande" "./data/songs/Te_llena_de_vida")


for dir in "${directorios[@]}"; do
    for file in $dir/*.dat; do
        echo "revisando $dir/$file"
        aspell check "$file"
    done
done