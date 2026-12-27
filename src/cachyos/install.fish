#!/usr/bin/env fish
# Client only. Never invoke makepkg or download sources.
function hop_fail
    echo "Hop: $argv" >&2
    exit 1
end

function hop_verified -a file digest
    test -f "$file"; or return 1
    set -l hash (sha256sum < "$file" | string split -f1 ' ')
    test "$hash" = "$digest"
end

function hop_install
    set -l pkg hop-browser
    set -l repo hoppiflow/Hop
    test (id -u) != 0; or hop_fail 'Запускай без sudo.'
    test (uname -m) = x86_64; or hop_fail 'Нужна система x86_64.'
    for bin in gh curl pacman vercmp sha256sum sudo flock
        command -q $bin; or hop_fail "Нет $bin. Для GitHub CLI установи github-cli и выполни gh auth login."
    end
    set -l root "$HOME/.cache"
    if set -q XDG_CACHE_HOME; and string match -q '/*' -- "$XDG_CACHE_HOME"
        set root "$XDG_CACHE_HOME"
    end
    set -l cache "$root/hop-browser"
    umask 077
    mkdir -p -- "$cache"; or hop_fail 'Кэш недоступен.'
    cd "$cache"; or hop_fail 'Кэш недоступен.'
    # Serialize writers to the partial file. The FD stays open for this block.
    begin
        flock -n 9; or hop_fail 'Установка уже выполняется.'
        set -l query '[.[] | select(.draft==false and .prerelease==false and (.tag_name|startswith("linux-v"))) | .assets[] | select(.name|test("^hop-browser-[0-9]+[.][0-9]+[.][0-9]+-[0-9]+-x86_64[.]pkg[.]tar[.]zst$"))] | first | select(.!=null) | [.name,.id,.size,.digest] | @tsv'
        set -l row (gh api --hostname github.com "repos/$repo/releases?per_page=100" --jq "$query")
        or hop_fail 'Проверь gh auth login и доступ к репозиторию.'
        test (count $row) -eq 1; or hop_fail 'Готовый Linux-пакет ещё не опубликован. Сборка не запускалась.'
        set -l fields (string split \t -- "$row")
        test (count $fields) -eq 4; or hop_fail 'Неполные метаданные.'
        set -l name $fields[1]
        set -l id $fields[2]
        set -l size $fields[3]
        set -l digest (string replace -r '^sha256:' '' -- "$fields[4]")
        set -l match (string match -r '^hop-browser-([0-9]+\.[0-9]+\.[0-9]+-[0-9]+)-x86_64\.pkg\.tar\.zst$' -- "$name")
        test (count $match) -eq 2; and string match -qr '^[1-9][0-9]*$' -- "$id"; and string match -qr '^[1-9][0-9]*$' -- "$size"; and string match -qr '^[0-9a-f]{64}$' -- "$digest"
        or hop_fail 'Некорректные данные релиза.'
        set -l hop_version $match[2]
        set -l current (pacman -Q "$pkg" 2>/dev/null | string split -f2 ' ')
        if test (count $current) -eq 1; and test (vercmp "$current" "$hop_version") -ge 0
            echo "Hop $current уже установлен."
            return 0
        end
        set -l file "$cache/$name"
        if hop_verified "/var/cache/pacman/pkg/$name" "$digest"
            set file "/var/cache/pacman/pkg/$name"
        else if not hop_verified "$file" "$digest"
            set -l part "$file.$digest.part"
            if not hop_verified "$part" "$digest"
                if test -f "$part"; and test (stat -c %s -- "$part") -ge "$size"
                    rm -f -- "$part"; or hop_fail 'Ошибка кэша.'
                end
                echo "Загрузка Hop $hop_version ($size байт)…"
                set -l token (gh auth token --hostname github.com)
                or hop_fail 'Не удалось получить доступ к GitHub.'
                printf 'Authorization: Bearer %s\n' "$token" | curl -q --proto '=https' --proto-redir '=https' --location --fail --progress-bar --continue-at - --retry 3 --connect-timeout 20 --header @- --header 'Accept: application/octet-stream' --output "$part" "https://api.github.com/repos/$repo/releases/assets/$id"
                or hop_fail 'Загрузка прервана. Повтори команду для продолжения.'
            end
            if not hop_verified "$part" "$digest"
                rm -f -- "$part"
                hop_fail 'Ошибка SHA-256. Установка отменена.'
            end
            mv -fT -- "$part" "$file"; or hop_fail 'Ошибка записи кэша.'
        end
        test (pacman -Qp "$file") = "$pkg $hop_version"; or hop_fail 'Имя или версия не совпадает.'
        sudo pacman -U --needed "$file"; or hop_fail 'pacman не завершил установку.'
        echo 'Готово. Запусти hop или выбери Hop в меню приложений.'
    end 9>install.lock
end
hop_install
