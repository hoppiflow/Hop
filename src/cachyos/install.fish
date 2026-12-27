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
    for bin in pacman vercmp sha256sum sudo flock
        command -q $bin; or hop_fail "Не найдена команда $bin."
    end
    set -l mode install
    set -l expected
    if test "$argv[1]" = --probe; or test "$argv[1]" = --update
        set mode $argv[1]
        set expected $argv[2]
        set argv
    end
    set -l local_file
    if test (count $argv) -gt 0
        test (count $argv) -eq 1; and test -f "$argv[1]"; or hop_fail 'Укажи один файл hop-browser-*.pkg.tar.zst.'
        set local_file (path resolve -- "$argv[1]")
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
        set -l name
        set -l digest
        set -l id 1
        set -l size 1
        if set -q local_file[1]
            set name (path basename -- "$local_file")
            set -l sums (path dirname -- "$local_file")/SHA256SUMS
            test -f "$sums"; or hop_fail 'Рядом с пакетом нужен SHA256SUMS из доверенного релиза Hop.'
            set digest (awk -v file="$name" 'NF==2 && $2==file {print $1}' "$sums")
            test (count $digest) -eq 1; or hop_fail 'Нет однозначной контрольной суммы для этого пакета.'
        else
            command -q gh; and command -q curl; or hop_fail 'Для онлайн-установки нужны github-cli и curl. Для локальной укажи путь к пакету.'
            set -l query '[.[] | select(.draft==false and .prerelease==false and (.tag_name|startswith("linux-v"))) | .assets[] | select(.name|test("^hop-browser-[0-9]+[.][0-9]+[.][0-9]+-[0-9]+-x86_64[.]pkg[.]tar[.]zst$"))] | first | select(.!=null) | [.name,.id,.size,.digest] | @tsv'
            set -l row
            for attempt in 1 2 3
                set row (timeout 12s gh api --hostname github.com "repos/$repo/releases?per_page=100" --jq "$query" 2>&1)
                set -l rc $status
                if test $rc -eq 0
                    break
                end
                set -l reason (string join ' ' -- $row)
                if test $rc -eq 124; or string match -riq 'timeout|timed out|dial tcp|no such host|network is unreachable|connection (reset|refused)|temporary failure|unexpected EOF|HTTP 5[0-9][0-9]' -- "$reason"
                    if test $attempt -eq 3
                        hop_fail 'Нет ответа от api.github.com после трёх попыток. Проверь соединение или укажи локальный пакет.'
                    end
                    echo "GitHub не отвечает. Повтор после попытки $attempt из 3…" >&2
                    sleep $attempt
                    continue
                end
                if string match -riq 'HTTP 404' -- "$reason"
                    hop_fail "GitHub вернул 404. Проверь доступ к закрытому репозиторию $repo через gh auth status и gh api repos/$repo."
                end
                if string match -riq 'HTTP 401|gh auth login' -- "$reason"
                    hop_fail 'Проверь вход через gh auth login --hostname github.com.'
                end
                hop_fail "Не удалось получить релизы GitHub. $reason"
            end
            test (count $row) -eq 1; or hop_fail 'Готовый Linux-пакет ещё не опубликован. Локальная сборка не требуется.'
            set -l fields (string split \t -- "$row")
            test (count $fields) -eq 4; or hop_fail 'Неполные метаданные.'
            set name $fields[1]
            set id $fields[2]
            set size $fields[3]
            set digest (string replace -r '^sha256:' '' -- "$fields[4]")
        end
        set -l match (string match -r '^hop-browser-([0-9]+\.[0-9]+\.[0-9]+-[0-9]+)-x86_64\.pkg\.tar\.zst$' -- "$name")
        test (count $match) -eq 2; and string match -qr '^[1-9][0-9]*$' -- "$id"; and string match -qr '^[1-9][0-9]*$' -- "$size"; and string match -qr '^[0-9a-f]{64}$' -- "$digest"
        or hop_fail 'Некорректные данные релиза.'
        set -l hop_version $match[2]
        set -l current (pacman -Q "$pkg" 2>/dev/null | string split -f2 ' ')
        if test (count $current) -eq 1; and test (vercmp "$current" "$hop_version") -ge 0
            if test "$mode" != install
                echo CURRENT
                return 0
            end
            echo "Hop $current уже установлен."
            return 0
        end
        if test "$mode" = --probe
            echo "AVAILABLE $hop_version"
            return 0
        end
        if test "$mode" = --update; and test "$expected" != "$hop_version"
            hop_fail 'Релиз сменился. Повтори проверку.'
        end
        set -l file "$cache/$name"
        if set -q local_file[1]
            hop_verified "$local_file" "$digest"; or hop_fail 'Ошибка SHA-256 локального пакета.'
            set file "$local_file"
        else if hop_verified "/var/cache/pacman/pkg/$name" "$digest"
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
        if test "$mode" = --update
            /usr/bin/pkexec /usr/bin/pacman -U --needed --noconfirm "$file"; or hop_fail 'Установка отменена.'
            echo "STAGED $hop_version"
            return 0
        end
        sudo pacman -U --needed "$file"; or hop_fail 'pacman не завершил установку.'
        echo 'Готово. Запусти hop или выбери Hop в меню приложений.'
    end 9>install.lock
end
hop_install $argv
