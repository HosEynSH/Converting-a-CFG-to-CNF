class CFG {
    constructor() {
        this.terminals = new Set();
        this.nonTerminals = new Set();
        this.startSymbol = '';
        this.productions = [];
        this.nonTerminalOrder = [];
        this.nullableSet = new Set();
        this.unitPairs = new Map();
    }

    // شکستن متن به اجزا مختلف
    parseInput(inputText) {
        const lines = inputText.trim().split('\n').map(line => line.trim());
        if (lines.length < 4) {
            throw new Error('ورودی نامعتبر: فایل ورودی باید حداقل ۴ خط داشته باشد');
        }
        const numRules = parseInt(lines[0]);
        if (isNaN(numRules)) {
            throw new Error('خط اول باید تعداد قوانین را مشخص کند');
        }
        this.terminals = new Set(lines[1].split(/\s+/).filter(Boolean));
        const nonTerminalsLine = lines[2].split(/\s+/).filter(Boolean);
        this.nonTerminals = new Set(nonTerminalsLine);
        this.startSymbol = nonTerminalsLine[0];
        this.nonTerminalOrder = nonTerminalsLine;
        this.productions = [];
        for (let i = 3; i < 3 + numRules && i < lines.length; i++) {
            const line = lines[i];
            if (!line.includes('->')) continue;
            const [leftPart, rightPart] = line.split('->').map(part => part.trim());
            const left = leftPart;
            if (!this.nonTerminals.has(left)) {
                throw new Error(`غیرترمینال نامعتبر '${left}' در خط ${i + 1}`);
            }
            const alternatives = rightPart.split('|').map(alt => alt.trim());
            for (const alt of alternatives) {
                if (alt === '@') {
                    this.productions.push({ left, right: [] });
                } else {
                    const symbols = this.splitSymbols(alt);
                    this.productions.push({ left, right: symbols });
                }
            }
        }
    }

    splitSymbols(str) {
        const re = /[A-Z]\d*|[a-z]|@/g;
        return str.match(re) || [];
    }

    // اضافه کردن نماد استارت
    addNewStartSymbol() {
        let newStart = 'S0';
        if (this.nonTerminals.has(newStart)) {
            let i = 1;
            while (this.nonTerminals.has(`S${i}`)) i++;
            newStart = `S${i}`;
        }
        this.nonTerminals.add(newStart);
        this.productions.unshift({ left: newStart, right: [this.startSymbol] });
        this.startSymbol = newStart;
    }

    // چک کردن رشته های تهی
    computeNullableSet() {
        this.nullableSet = new Set();
        let changed = true;
        while (changed) {
            changed = false;
            for (const prod of this.productions) {
                if (prod.right.length === 0) {
                    if (!this.nullableSet.has(prod.left)) {
                        this.nullableSet.add(prod.left);
                        changed = true;
                    }
                    continue;
                }
                const isNullable = prod.right.every(sym => this.nonTerminals.has(sym) && this.nullableSet.has(sym));
                if (isNullable && !this.nullableSet.has(prod.left)) {
                    this.nullableSet.add(prod.left);
                    changed = true;
                }
            }
        }
    }

    // حذف و جایگزینی قواعد تهی
    removeEpsilonProductions() {
        this.computeNullableSet();
        const newProductions = [];
        for (const prod of this.productions) {
            if (prod.right.length === 0) continue;
            const nullableIndices = prod.right.map((sym, i) => this.nullableSet.has(sym) ? i : -1).filter(i => i !== -1);
            const combinations = this.getCombinations(prod.right, nullableIndices);
            for (const combo of combinations) {
                if (combo.length > 0) {
                    newProductions.push({ left: prod.left, right: combo });
                }
            }
        }
        this.productions = newProductions;
    }

    getCombinations(symbols, nullableIndices) {
        const results = [symbols];
        const n = nullableIndices.length;
        for (let i = 1; i < (1 << n); i++) {
            const toRemove = new Set();
            for (let j = 0; j < n; j++) {
                if ((i >> j) & 1) {
                    toRemove.add(nullableIndices[j]);
                }
            }
            const newCombo = symbols.filter((s, idx) => !toRemove.has(idx));
            results.push(newCombo);
        }
        return results;
    }

    // حذف و جایگزینی قوانین یکه
    removeUnitProductions() {
        let prodsNoUnits = [];
        let unitProds = [];
        this.productions.forEach(p => {
            if (p.right.length === 1 && this.nonTerminals.has(p.right[0])) {
                unitProds.push(p);
            } else {
                prodsNoUnits.push(p);
            }
        });
        let unitClosures = new Map();
        this.nonTerminals.forEach(nt => {
            let closure = new Set([nt]);
            let changed = true;
            while (changed) {
                changed = false;
                closure.forEach(C => {
                    unitProds.forEach(p => {
                        if (p.left === C && !closure.has(p.right[0])) {
                            closure.add(p.right[0]);
                            changed = true;
                        }
                    });
                });
            }
            unitClosures.set(nt, closure);
        });
        let finalProds = [...prodsNoUnits];
        unitClosures.forEach((closure, A) => {
            closure.forEach(B => {
                if (A !== B) {
                    prodsNoUnits.forEach(p => {
                        if (p.left === B) {
                            finalProds.push({ left: A, right: p.right });
                        }
                    });
                }
            });
        });
        this.productions = finalProds;
    }

    // حذف نماد های ایزوله
    removeUselessSymbols() {
        const productive = new Set();
        let changed = true;
        while (changed) {
            changed = false;
            this.productions.forEach(p => {
                if (!productive.has(p.left)) {
                    if (p.right.every(s => this.terminals.has(s) || productive.has(s))) {
                        productive.add(p.left);
                        changed = true;
                    }
                }
            });
        }
        this.productions = this.productions.filter(p => productive.has(p.left) && p.right.every(s => this.terminals.has(s) || productive.has(s)));
        this.nonTerminals = new Set([...this.nonTerminals].filter(nt => productive.has(nt)));
        const reachable = new Set();
        if (this.nonTerminals.has(this.startSymbol)) {
            reachable.add(this.startSymbol);
        }
        changed = true;
        while (changed) {
            changed = false;
            this.productions.forEach(p => {
                if (reachable.has(p.left)) {
                    p.right.forEach(s => {
                        if (this.nonTerminals.has(s) && !reachable.has(s)) {
                            reachable.add(s);
                            changed = true;
                        }
                    });
                }
            });
        }
        this.productions = this.productions.filter(p => reachable.has(p.left));
        this.nonTerminals = new Set([...this.nonTerminals].filter(nt => reachable.has(nt)));
    }

    //ساختن نماد های جدید واسه متغیر های بیستر از یک
    replaceTerminals() {
        const newProductions = [];
        const terminalProductions = new Map();
        let newVarCounter = 1;
        this.productions.forEach(p => {
            if (p.right.length > 1) {
                const newRight = p.right.map(s => {
                    if (this.terminals.has(s)) {
                        if (!terminalProductions.has(s)) {
                            let newVar = `T${newVarCounter++}`;
                            while (this.nonTerminals.has(newVar)) { newVar = `T${newVarCounter++}`; }
                            terminalProductions.set(s, newVar);
                            this.nonTerminals.add(newVar);
                        }
                        return terminalProductions.get(s);
                    }
                    return s;
                });
                newProductions.push({ left: p.left, right: newRight });
            } else {
                newProductions.push(p);
            }
        });
        terminalProductions.forEach((newVar, term) => {
            newProductions.push({ left: newVar, right: [term] });
        });
        this.productions = newProductions;
    }

    // جدا کردن سمت راست های بیشتر از 2 
    breakLongProductions() {
        let finalProductions = [];
        let worklist = [...this.productions];
        let newVarCounter = 1;
        while (worklist.length > 0) {
            const p = worklist.shift();
            if (p.right.length > 2) {
                let newVar = `C${newVarCounter++}`;
                while (this.nonTerminals.has(newVar)) { newVar = `C${newVarCounter++}`; }
                this.nonTerminals.add(newVar);
                const firstSymbol = p.right.shift();
                finalProductions.push({ left: p.left, right: [firstSymbol, newVar] });
                worklist.push({ left: newVar, right: p.right });
            } else {
                finalProductions.push(p);
            }
        }
        this.productions = finalProductions;
    }

    // اجرا تمام مراحل بالا
    convertToCNF() {
        this.addNewStartSymbol();
        this.removeEpsilonProductions();
        this.removeUnitProductions();
        this.replaceTerminals();
        this.breakLongProductions();
        return this.generateOutput();
    }

    // تبدیل به متن برای خروجی
    generateOutput() {
        const outputLines = [];
        const finalNonTerminalsSet = new Set(this.nonTerminals);
        const orderedNonTerminals = [];
        if (finalNonTerminalsSet.has(this.startSymbol)) {
            orderedNonTerminals.push(this.startSymbol);
            finalNonTerminalsSet.delete(this.startSymbol);
        }
        for (const nt of this.nonTerminalOrder) {
            if (finalNonTerminalsSet.has(nt)) {
                orderedNonTerminals.push(nt);
                finalNonTerminalsSet.delete(nt);
            }
        }
        orderedNonTerminals.push(...[...finalNonTerminalsSet].sort());
        const prodMap = new Map();
        orderedNonTerminals.forEach(nt => prodMap.set(nt, new Set()));
        this.productions.forEach(p => {
            if (prodMap.has(p.left)) {
                prodMap.get(p.left).add(p.right.join(''));
            }
        });
        const productionLines = [];
        orderedNonTerminals.forEach(nt => {
            if (prodMap.has(nt) && prodMap.get(nt).size > 0) {
                productionLines.push(`${nt} -> ${[...prodMap.get(nt)].sort().join(' | ')}`);
            }
        });
        outputLines.push(productionLines.length.toString());
        outputLines.push([...this.terminals].sort().join(' '));
        outputLines.push(orderedNonTerminals.join(' '));
        outputLines.push(...productionLines);
        return outputLines.join('\n');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const fileInput = document.getElementById('fileInput');
    const manualInput = document.getElementById('manualInput');
    const fileName = document.getElementById('fileName');
    const convertBtn = document.getElementById('convertBtn');
    const exampleBtn = document.getElementById('exampleBtn');
    const downloadBtn = document.getElementById('downloadBtn');
    const output = document.getElementById('output');
    const uploadArea = document.querySelector('.upload-area');
    const allButtons = document.querySelectorAll('button');
    function createRipple(event) {
        const button = event.currentTarget;
        const circle = document.createElement("span");
        const diameter = Math.max(button.clientWidth, button.clientHeight);
        const radius = diameter / 2;

        circle.style.width = circle.style.height = `${diameter}px`;
        circle.style.left = `${event.clientX - button.offsetLeft - radius}px`;
        circle.style.top = `${event.clientY - button.offsetTop - radius}px`;
        circle.classList.add("ripple");

        const ripple = button.getElementsByClassName("ripple")[0];
        if (ripple) {
            ripple.remove();
        }
        button.appendChild(circle);
    }
    
    allButtons.forEach(button => {
        button.addEventListener("click", createRipple);
    });
    const processInputText = (text) => {
        manualInput.value = text;
    };
    fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            fileName.textContent = file.name;
            const reader = new FileReader();
            reader.onload = (event) => processInputText(event.target.result);
            reader.readAsText(file);
        }
    });
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });
    uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('dragover'));
    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        const file = e.dataTransfer.files[0];
        if (file) {
            fileName.textContent = file.name;
            fileInput.files = e.dataTransfer.files;
            const reader = new FileReader();
            reader.onload = (event) => processInputText(event.target.result);
            reader.readAsText(file);
        }
    });

    convertBtn.addEventListener('click', () => {
        document.body.classList.remove('success-theme');

        const inputText = manualInput.value.trim();
        if (!inputText) {
            output.textContent = 'لطفاً ورودی گرامر را وارد کنید';
            return;
        }
        
        try {
            const cfg = new CFG();
            cfg.parseInput(inputText);
            const result = cfg.convertToCNF();
            output.textContent = result;
            document.body.classList.add('success-theme');
            confetti({
                particleCount: 150,
                spread: 90,
                origin: { y: 0.6 },
                colors: ['#FFD700', '#f1c40f', '#ecf0f1', '#FFF']
            });

        } catch (error) {
            output.textContent = `خطا: ${error.message}`;
            document.body.classList.remove('success-theme');
        }
    });
    exampleBtn.addEventListener('click', () => {
        const exampleText = `3
a b
S A B
S -> ASB
A -> aAS | a | @
B -> SbS | A | bb`;
        processInputText(exampleText);
        output.textContent = 'مثال نمونه بارگذاری شد. دکمه "تبدیل به CNF" را بزنید.';
        // بازگرداندن تم به حالت اولیه
        document.body.classList.remove('success-theme');
    });

    downloadBtn.addEventListener('click', () => {
        const content = output.textContent;
        if (!content || content.startsWith('خطا:') || content.startsWith('لطفاً')) {
            alert('هیچ خروجی معتبری برای دانلود موجود نیست');
            return;
        }
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'cnf_output.txt';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });
});