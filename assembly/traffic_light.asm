; ===============================================
; TRAFFIC LIGHT CONTROLLER SIMULATION (ENHANCED)
; 8086 Assembly Language Project - emu8086
; Authors: Abira Batool, Syed Hassan Mubarak, Zain Abdullah
; Supervisor: Ma'am Waseeqa Ghazanfer
;
; Keys:
;   A  Automatic mode
;   M  Manual mode        N  Next phase (manual)
;   E  Emergency (all red); press A or M to leave
;   P  Pedestrian crossing request
;   F  Night mode (flashing yellow)
;   +  Longer green       -  Shorter green
;   R  Reset statistics   Q  Quit
;
; SERIAL PROTOCOL (COM1, 9600 8N1): '0'..'6' phase, 'E','F','A','M','P'
; ===============================================

.MODEL SMALL
.STACK 100h

; print a string at row, column, colour
SHOW MACRO m_row, m_col, m_clr, m_txt
    MOV DH, m_row
    MOV DL, m_col
    MOV BL, m_clr
    LEA SI, m_txt
    CALL PRINT_AT
ENDM

.DATA
    ; Modes
    M_AUTO      EQU 0
    M_MANUAL    EQU 1
    M_EMERG     EQU 2
    M_NIGHT     EQU 3

    ; Lamp values
    L_OFF       EQU 0
    L_RED       EQU 1
    L_YELLOW    EQU 2
    L_GREEN     EQU 3

    ; What the clock check asks the main loop to redraw
    UPD_NONE    EQU 0
    UPD_TIMER   EQU 1
    UPD_LAMPS   EQU 2
    UPD_FULL    EQU 3

    ; Number of main-loop passes between DOS clock reads
    POLL_DIV    EQU 8

    ; Phases
    ; 0 NS green    1 NS yellow    2 all red
    ; 3 EW green    4 EW yellow    5 all red
    ; 6 pedestrian walk (all red)
    ns_table    DB L_GREEN, L_YELLOW, L_RED, L_RED,   L_RED,    L_RED, L_RED
    ew_table    DB L_RED,   L_RED,    L_RED, L_GREEN, L_YELLOW, L_RED, L_RED

    ; Durations in seconds
    green_time  DB 10
    yellow_time EQU 5
    clear_time  EQU 2
    walk_time   EQU 8
    MIN_GREEN   EQU 5
    MAX_GREEN   EQU 10

    mode        DB M_AUTO
    phase       DB 0
    timer       DB 10
    resume_to   DB 3        ; phase that follows the walk phase
    ped_wait    DB 0
    blink       DB 0
    last_tick   DW 0        ; last counted second boundary (1/100 s, 0..5999)
    poll_cnt    DB POLL_DIV
    redraw      DB 0        ; set by HANDLE_KEY when the screen must be updated

    serial_on   DB 1        ; SERIAL: 1 = send protocol bytes on COM1, 0 = off (plain emu8086)

    cycle_count DW 0
    ped_count   DW 0
    emerg_count DW 0

    ns_lamp     DB 0
    ew_lamp     DB 0
    ns_shown    DB 0FFh     ; lamp state currently on screen (FFh = nothing yet)
    ew_shown    DB 0FFh

    title1      DB '+', 70 DUP('-'), '+', 0
    title2      DB '|', 17 DUP(' '), 'TRAFFIC LIGHT CONTROLLER SIMULATION', 18 DUP(' '), '|', 0
    ns_label    DB 'NORTH-SOUTH', 0
    ew_label    DB 'EAST-WEST', 0
    lamp_on     DB 8 DUP(0DBh), 0

    txt_off     DB 'OFF   ', 0
    txt_red     DB 'RED   ', 0
    txt_yellow  DB 'YELLOW', 0
    txt_green   DB 'GREEN ', 0

    mode_label  DB 'Mode            :', 0
    time_label  DB 'Time left (s)   :', 0
    green_label DB 'Green time (s)  :', 0
    ped_label   DB 'Pedestrian      :', 0
    cyc_label   DB 'Cycles completed:', 0
    pcnt_label  DB 'Crossings served:', 0
    ecnt_label  DB 'Emergencies     :', 0

    name_auto   DB 'AUTOMATIC     ', 0
    name_manual DB 'MANUAL        ', 0
    name_emerg  DB 'EMERGENCY     ', 0
    name_night  DB 'NIGHT FLASHING', 0

    ped_idle    DB '-             ', 0
    ped_waiting DB 'WAITING       ', 0
    ped_walking DB 'WALK NOW      ', 0

    no_time     DB '--   ', 0

    help1       DB '[A]uto  [M]anual  [N]ext  [E]mergency  [P]edestrian', 0
    help2       DB '[F] Night  [+/-] Green time  [R]eset stats  [Q]uit', 0

    exit_msg    DB 'Thank you for using Traffic Light Controller!', 0Dh, 0Ah
                DB 'Project by: Abira Batool, Syed Hassan Mubarak, Zain Abdullah', 0Dh, 0Ah, '$'

.CODE
MAIN PROC
    MOV AX, @DATA
    MOV DS, AX

    MOV AX, 0003h           ; 80x25 text mode, clears screen
    INT 10h
    MOV AH, 01h             ; hide cursor
    MOV CX, 2607h
    INT 10h

    CALL LOAD_TIMER         ; timer comes from the phase table, not a constant
    CALL DRAW_STATIC
    CALL DRAW_STATUS
    CALL RESET_CLOCK
    MOV poll_cnt, POLL_DIV
    CALL SERIAL_INIT        ; SERIAL: set up COM1 once
    CALL SEND_PHASE         ; SERIAL: tell the website/Arduino the starting phase

MAIN_LOOP:
    MOV AH, 01h             ; key waiting? (cheap, done every pass)
    INT 16h
    JZ NO_KEY
    MOV AH, 00h             ; read it
    INT 16h
    CMP AL, 'a'
    JB GOT_KEY
    CMP AL, 'z'
    JA GOT_KEY
    SUB AL, 20h             ; to upper case
GOT_KEY:
    CMP AL, 'Q'
    JNE NOT_QUIT
    JMP QUIT
NOT_QUIT:
    MOV redraw, 0
    CALL HANDLE_KEY
    CMP redraw, 0           ; redraw only if the key changed something
    JE NO_KEY
    CALL DRAW_STATUS

NO_KEY:
    DEC poll_cnt            ; read the DOS clock only every POLL_DIV passes
    JZ POLL_CLOCK
    JMP MAIN_LOOP

POLL_CLOCK:
    MOV poll_cnt, POLL_DIV
    CALL CHECK_CLOCK        ; AL = UPD_xxx
    CMP AL, UPD_FULL
    JE DO_FULL
    CMP AL, UPD_LAMPS
    JE DO_LAMPS
    CMP AL, UPD_TIMER
    JE DO_TIMER
    JMP MAIN_LOOP
DO_FULL:
    CALL DRAW_STATUS
    JMP MAIN_LOOP
DO_LAMPS:
    CALL DRAW_LAMPS
    JMP MAIN_LOOP
DO_TIMER:
    CALL DRAW_TIMER
    JMP MAIN_LOOP

QUIT:
    MOV AX, 0003h
    INT 10h
    LEA DX, exit_msg
    MOV AH, 09h
    INT 21h
    MOV AX, 4C00h
    INT 21h
MAIN ENDP

; ---------- SERIAL: initialise COM1 = 9600 baud, 8 data bits, no parity, 1 stop ----------
SERIAL_INIT PROC
    PUSH AX
    PUSH DX
    CMP serial_on, 0
    JE SRI_DONE
    MOV AH, 00h             ; BIOS serial: initialise port
    MOV AL, 0E3h            ; 111 00 0 11 = 9600, none, 1 stop, 8 bits
    MOV DX, 0               ; COM1
    INT 14h
SRI_DONE:
    POP DX
    POP AX
    RET
SERIAL_INIT ENDP

; ---------- SERIAL: send the character in AL on COM1 (all registers preserved) ----------
SEND_CHAR PROC
    PUSH AX
    PUSH DX
    CMP serial_on, 0
    JE SC_DONE
    MOV AH, 01h             ; BIOS serial: send character in AL
    MOV DX, 0               ; COM1
    INT 14h
SC_DONE:
    POP DX
    POP AX
    RET
SEND_CHAR ENDP

; ---------- SERIAL: send the current phase as '0'..'6' ----------
SEND_PHASE PROC
    PUSH AX
    MOV AL, phase
    ADD AL, '0'
    CALL SEND_CHAR
    POP AX
    RET
SEND_PHASE ENDP

; ---------- AX = current time in 1/100 s since the start of the minute ----------
GET_NOW PROC
    PUSH BX
    PUSH CX
    PUSH DX
    MOV AH, 2Ch             ; DOS get time: DH = seconds, DL = 1/100 s
    INT 21h
    MOV BL, DL              ; hundredths
    MOV BH, 0
    MOV AL, DH
    MOV AH, 0
    MOV CL, 100
    MUL CL                  ; AX = seconds * 100  (max 5900)
    ADD AX, BX              ; + hundredths        (max 5999)
    POP DX
    POP CX
    POP BX
    RET
GET_NOW ENDP

; ---------- restart the one-second clock from "now" ----------
RESET_CLOCK PROC
    PUSH AX
    CALL GET_NOW
    MOV last_tick, AX
    POP AX
    RET
RESET_CLOCK ENDP

; ---------- count every whole second that has elapsed ----------
; returns AL = UPD_NONE / UPD_TIMER / UPD_LAMPS / UPD_FULL
CHECK_CLOCK PROC
    PUSH BX
    PUSH CX
    PUSH DX
    MOV BL, UPD_NONE        ; strongest redraw request so far
    CALL GET_NOW
    SUB AX, last_tick       ; elapsed 1/100 s since the last counted second
    JAE CC_ELAPSED
    ADD AX, 6000            ; clock passed 59.99 -> 0.00 (rollover)
CC_ELAPSED:
    MOV DX, AX
CC_LOOP:
    CMP DX, 100
    JB CC_END               ; less than one full second left
    SUB DX, 100
    ADD last_tick, 100      ; advance the reference by exactly one second
    CMP last_tick, 6000
    JB CC_TICK
    SUB last_tick, 6000
CC_TICK:
    CALL ONE_SECOND         ; AL = what changed
    CMP AL, BL
    JBE CC_LOOP
    MOV BL, AL
    JMP CC_LOOP
CC_END:
    MOV AL, BL
    POP DX
    POP CX
    POP BX
    RET
CHECK_CLOCK ENDP

; ---------- act on the key in AL ----------
HANDLE_KEY PROC
    CMP AL, 'A'
    JNE HK_M
    CMP mode, M_AUTO
    JE HK_A_DONE
    CALL LEAVE_SPECIAL
    MOV mode, M_AUTO
    CALL LOAD_TIMER
    CALL RESET_CLOCK
    MOV AL, 'A'             ; SERIAL
    CALL SEND_CHAR
    MOV redraw, 1
HK_A_DONE:
    RET
HK_M:
    CMP AL, 'M'
    JNE HK_N
    CMP mode, M_MANUAL
    JE HK_M_DONE
    CALL LEAVE_SPECIAL
    MOV mode, M_MANUAL
    MOV AL, 'M'             ; SERIAL
    CALL SEND_CHAR
    MOV redraw, 1
HK_M_DONE:
    RET
HK_N:
    CMP AL, 'N'
    JNE HK_E
    CMP mode, M_MANUAL
    JNE HK_N_DONE
    CALL NEXT_PHASE         ; NEXT_PHASE sends the new phase itself
    MOV redraw, 1
HK_N_DONE:
    RET
HK_E:
    CMP AL, 'E'
    JNE HK_P
    CMP mode, M_EMERG
    JE HK_E_DONE
    MOV mode, M_EMERG
    INC emerg_count
    MOV AL, 'E'             ; SERIAL
    CALL SEND_CHAR
    MOV redraw, 1
HK_E_DONE:
    RET
HK_P:
    CMP AL, 'P'
    JNE HK_F
    CMP phase, 6            ; already walking
    JE HK_P_DONE
    CMP mode, M_AUTO
    JE HK_P_SET
    CMP mode, M_MANUAL
    JNE HK_P_DONE
HK_P_SET:
    CMP ped_wait, 1         ; already waiting
    JE HK_P_DONE
    MOV ped_wait, 1
    MOV AL, 'P'             ; SERIAL
    CALL SEND_CHAR
    MOV redraw, 1
HK_P_DONE:
    RET
HK_F:
    CMP AL, 'F'
    JNE HK_PLUS
    CMP mode, M_NIGHT       ; already in night mode: keep blinking undisturbed
    JE HK_F_DONE
    MOV mode, M_NIGHT
    MOV blink, 1
    MOV ped_wait, 0
    CALL RESET_CLOCK
    MOV AL, 'F'             ; SERIAL
    CALL SEND_CHAR
    MOV redraw, 1
HK_F_DONE:
    RET
HK_PLUS:
    CMP AL, '+'
    JE HK_INC
    CMP AL, '='             ; same key without Shift
    JNE HK_MINUS
HK_INC:
    CMP green_time, MAX_GREEN
    JAE HK_INC_DONE
    INC green_time
    MOV redraw, 1
HK_INC_DONE:
    RET
HK_MINUS:
    CMP AL, '-'
    JNE HK_R
    CMP green_time, MIN_GREEN
    JBE HK_DEC_DONE
    DEC green_time
    MOV redraw, 1
HK_DEC_DONE:
    RET
HK_R:
    CMP AL, 'R'
    JNE HK_DONE
    MOV cycle_count, 0
    MOV ped_count, 0
    MOV emerg_count, 0
    MOV redraw, 1
HK_DONE:
    RET
HANDLE_KEY ENDP

; ---------- leaving emergency/night: restart from all red ----------
LEAVE_SPECIAL PROC
    CMP mode, M_EMERG
    JE LS_RESTART
    CMP mode, M_NIGHT
    JNE LS_DONE
LS_RESTART:
    MOV phase, 5            ; all red, then NS green
    MOV timer, clear_time
    CALL RESET_CLOCK
    CALL SEND_PHASE         ; SERIAL: announce phase 5
LS_DONE:
    RET
LEAVE_SPECIAL ENDP

; ---------- runs once per elapsed second ----------
; returns AL = UPD_NONE / UPD_TIMER / UPD_LAMPS / UPD_FULL
ONE_SECOND PROC
    CMP mode, M_NIGHT
    JNE OS_AUTO
    XOR blink, 1
    MOV AL, UPD_LAMPS       ; only the lamps change while blinking
    RET
OS_AUTO:
    CMP mode, M_AUTO
    JNE OS_NO_CHANGE
    DEC timer
    JNZ OS_TIMER
    CALL NEXT_PHASE
    MOV AL, UPD_FULL
    RET
OS_TIMER:
    MOV AL, UPD_TIMER
    RET
OS_NO_CHANGE:
    MOV AL, UPD_NONE
    RET
ONE_SECOND ENDP

; ---------- advance to the next safe phase ----------
NEXT_PHASE PROC
    MOV AL, phase
    CMP AL, 6               ; walk finished
    JNE NP_NOT_WALK
    MOV AL, resume_to
    JMP NP_SET

NP_NOT_WALK:
    CMP AL, 2               ; end of an all-red phase?
    JE NP_CLEAR
    CMP AL, 5
    JE NP_CLEAR
    INC AL
    CMP AL, 5               ; EW yellow ended = one full cycle
    JNE NP_SET
    INC cycle_count
    JMP NP_SET

NP_CLEAR:
    INC AL                  ; 2 -> 3, 5 -> 6
    CMP AL, 6
    JNE NP_PED
    MOV AL, 0               ; 5 -> 0
NP_PED:
    CMP ped_wait, 1
    JNE NP_SET
    MOV resume_to, AL
    MOV ped_wait, 0
    INC ped_count
    MOV AL, 6

NP_SET:
    MOV phase, AL
    CALL LOAD_TIMER
    CALL SEND_PHASE         ; SERIAL: announce the new phase
    RET
NEXT_PHASE ENDP

; ---------- set the timer for the current phase ----------
LOAD_TIMER PROC
    MOV AL, phase
    CMP AL, 0
    JE LT_GREEN
    CMP AL, 3
    JE LT_GREEN
    CMP AL, 1
    JE LT_YELLOW
    CMP AL, 4
    JE LT_YELLOW
    CMP AL, 6
    JE LT_WALK
    MOV timer, clear_time
    RET
LT_GREEN:
    MOV AL, green_time
    MOV timer, AL
    RET
LT_YELLOW:
    MOV timer, yellow_time
    RET
LT_WALK:
    MOV timer, walk_time
    RET
LOAD_TIMER ENDP

; ---------- direct video memory print (0-terminated) ----------
; DH = row, DL = column, BL = colour, SI = string
; Clipped to the screen: nothing is drawn outside 80x25 and the text
; never wraps onto the next row.  All registers preserved.
PRINT_AT PROC
    PUSH AX
    PUSH BX
    PUSH CX
    PUSH DX
    PUSH SI
    PUSH DI
    PUSH ES

    CMP DH, 25              ; row off screen?
    JAE PA_DONE
    CMP DL, 80              ; column off screen?
    JAE PA_DONE

    MOV AX, 0B800h
    MOV ES, AX

    MOV AL, DH
    MOV AH, 0
    MOV CL, 80
    MUL CL                  ; AX = row * 80
    MOV CL, DL
    MOV CH, 0
    ADD AX, CX              ; AX = row * 80 + col
    SHL AX, 1               ; AX = byte offset
    MOV DI, AX

    MOV CL, 80
    SUB CL, DL              ; CL = cells left on this row (1..80)
    MOV CH, 0

PA_NEXT:
    MOV AL, [SI]
    CMP AL, 0
    JE PA_DONE
    MOV AH, BL
    MOV ES:[DI], AX
    ADD DI, 2
    INC SI
    LOOP PA_NEXT            ; stops at the end of the row

PA_DONE:
    POP ES
    POP DI
    POP SI
    POP DX
    POP CX
    POP BX
    POP AX
    RET
PRINT_AT ENDP

; ---------- print the number in AX at DH,DL via video memory ----------
; Clears 5 cells first, so no leftover digits remain.  Clipped to screen.
PRINT_NUM PROC
    PUSH AX
    PUSH BX
    PUSH CX
    PUSH DX
    PUSH SI
    PUSH DI
    PUSH ES

    CMP DH, 25              ; row off screen?
    JAE PN_EXIT
    CMP DL, 75              ; the 5 cells must fit on the row
    JA PN_EXIT

    PUSH AX                 ; save number to print
    MOV AX, 0B800h
    MOV ES, AX

    MOV AL, DH
    MOV AH, 0
    MOV CL, 80
    MUL CL
    MOV CL, DL
    MOV CH, 0
    ADD AX, CX
    SHL AX, 1
    MOV DI, AX

    ; erase old value (5 spaces)
    PUSH DI
    MOV CX, 5
    MOV AX, 0F20h
PN_CLR:
    MOV ES:[DI], AX
    ADD DI, 2
    LOOP PN_CLR
    POP DI

    POP AX                  ; restore number
    MOV BX, 10
    MOV CX, 0
PN_DIV:
    MOV DX, 0
    DIV BX
    PUSH DX
    INC CX
    CMP AX, 0
    JNE PN_DIV
PN_OUT:
    POP AX
    ADD AL, '0'
    MOV AH, 0Fh             ; white text
    MOV ES:[DI], AX
    ADD DI, 2
    LOOP PN_OUT

PN_EXIT:
    POP ES
    POP DI
    POP SI
    POP DX
    POP CX
    POP BX
    POP AX
    RET
PRINT_NUM ENDP

; ---------- draw one signal ----------
; AL = lit lamp, DL = column
DRAW_SIGNAL PROC
    PUSH AX
    PUSH BX
    PUSH DX
    PUSH SI
    LEA SI, lamp_on

    MOV DH, 6               ; red lamp
    MOV BL, 08h
    CMP AL, L_RED
    JNE DS_R
    MOV BL, 0Ch             ; primary red
DS_R:
    CALL PRINT_AT

    MOV DH, 8               ; yellow lamp
    MOV BL, 08h
    CMP AL, L_YELLOW
    JNE DS_Y
    MOV BL, 0Eh             ; primary yellow
DS_Y:
    CALL PRINT_AT

    MOV DH, 10              ; green lamp
    MOV BL, 08h
    CMP AL, L_GREEN
    JNE DS_G
    MOV BL, 0Ah             ; primary green
DS_G:
    CALL PRINT_AT

    ADD DL, 1               ; center colour label under 8-char lamp
    MOV DH, 12
    LEA SI, txt_off
    MOV BL, 08h
    CMP AL, L_RED
    JNE DS_T1
    LEA SI, txt_red
    MOV BL, 0Ch
DS_T1:
    CMP AL, L_YELLOW
    JNE DS_T2
    LEA SI, txt_yellow
    MOV BL, 0Eh
DS_T2:
    CMP AL, L_GREEN
    JNE DS_T3
    LEA SI, txt_green
    MOV BL, 0Ah
DS_T3:
    CALL PRINT_AT

    POP SI
    POP DX
    POP BX
    POP AX
    RET
DRAW_SIGNAL ENDP

; ---------- text that never changes (drawn once) ----------
DRAW_STATIC PROC
    PUSH BX
    PUSH DX
    PUSH SI
    SHOW 0,  4,  09h, title1        ; primary blue header
    SHOW 1,  4,  09h, title2
    SHOW 2,  4,  09h, title1
    SHOW 4,  16, 0Fh, ns_label
    SHOW 4,  53, 0Fh, ew_label
    SHOW 14, 22, 07h, mode_label
    SHOW 15, 22, 07h, time_label
    SHOW 16, 22, 07h, green_label
    SHOW 17, 22, 07h, ped_label
    SHOW 18, 22, 07h, cyc_label
    SHOW 19, 22, 07h, pcnt_label
    SHOW 20, 22, 07h, ecnt_label
    SHOW 22, 14, 0Fh, help1
    SHOW 23, 15, 07h, help2
    POP SI
    POP DX
    POP BX
    RET
DRAW_STATIC ENDP

; ---------- update only the countdown timer ----------
DRAW_TIMER PROC
    PUSH AX
    PUSH BX
    PUSH DX
    PUSH SI
    CMP mode, M_AUTO
    JNE DT_NO_TIME
    MOV DH, 15
    MOV DL, 40
    MOV AL, timer
    MOV AH, 0
    CALL PRINT_NUM
    JMP DT_END
DT_NO_TIME:
    SHOW 15, 40, 08h, no_time
DT_END:
    POP SI
    POP DX
    POP BX
    POP AX
    RET
DRAW_TIMER ENDP

; ---------- work out lamp states and redraw only the lamps that changed ----------
DRAW_LAMPS PROC
    PUSH AX
    PUSH BX
    PUSH DX
    CMP mode, M_EMERG
    JNE LP_NIGHT
    MOV ns_lamp, L_RED      ; emergency: red both ways
    MOV ew_lamp, L_RED
    JMP LP_DRAW
LP_NIGHT:
    CMP mode, M_NIGHT
    JNE LP_NORMAL
    MOV AL, L_OFF           ; night: alternate yellow / off
    CMP blink, 1
    JNE LP_SET
    MOV AL, L_YELLOW
LP_SET:
    MOV ns_lamp, AL
    MOV ew_lamp, AL
    JMP LP_DRAW
LP_NORMAL:
    MOV BL, phase
    MOV BH, 0
    MOV AL, ns_table[BX]
    MOV ns_lamp, AL
    MOV AL, ew_table[BX]
    MOV ew_lamp, AL
LP_DRAW:
    MOV AL, ns_lamp
    CMP AL, ns_shown
    JE LP_EW
    MOV ns_shown, AL
    MOV DL, 17
    CALL DRAW_SIGNAL
LP_EW:
    MOV AL, ew_lamp
    CMP AL, ew_shown
    JE LP_END
    MOV ew_shown, AL
    MOV DL, 53
    CALL DRAW_SIGNAL
LP_END:
    POP DX
    POP BX
    POP AX
    RET
DRAW_LAMPS ENDP

; ---------- redraw everything that can change ----------
DRAW_STATUS PROC
    PUSH AX
    PUSH BX
    PUSH DX
    PUSH SI

    CALL DRAW_LAMPS

    ; mode name (primary colours only)
    MOV DH, 14
    MOV DL, 40
    LEA SI, name_auto
    MOV BL, 0Ah             ; green
    CMP mode, M_MANUAL
    JNE ST_M1
    LEA SI, name_manual
    MOV BL, 09h             ; blue
ST_M1:
    CMP mode, M_EMERG
    JNE ST_M2
    LEA SI, name_emerg
    MOV BL, 0Ch             ; red
ST_M2:
    CMP mode, M_NIGHT
    JNE ST_M3
    LEA SI, name_night
    MOV BL, 0Eh             ; yellow
ST_M3:
    CALL PRINT_AT

    CALL DRAW_TIMER

    MOV DH, 16
    MOV DL, 40
    MOV AL, green_time
    MOV AH, 0
    CALL PRINT_NUM

    ; pedestrian status
    MOV DH, 17
    MOV DL, 40
    LEA SI, ped_idle
    MOV BL, 07h
    CMP ped_wait, 1
    JNE ST_P1
    LEA SI, ped_waiting
    MOV BL, 0Eh             ; yellow
ST_P1:
    CMP phase, 6
    JNE ST_P2
    CMP mode, M_EMERG
    JE ST_P2
    CMP mode, M_NIGHT
    JE ST_P2
    LEA SI, ped_walking
    MOV BL, 0Ah             ; green
ST_P2:
    CALL PRINT_AT

    MOV DH, 18
    MOV DL, 40
    MOV AX, cycle_count
    CALL PRINT_NUM
    MOV DH, 19
    MOV DL, 40
    MOV AX, ped_count
    CALL PRINT_NUM
    MOV DH, 20
    MOV DL, 40
    MOV AX, emerg_count
    CALL PRINT_NUM

    POP SI
    POP DX
    POP BX
    POP AX
    RET
DRAW_STATUS ENDP

END MAIN
