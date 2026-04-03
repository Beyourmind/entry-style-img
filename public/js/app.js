let rows1 = [];
let rows2 = [];
let rows3 = [];
let dbFilesArray = [];
let filesArray = [];
let dbOriginalFiles = [];
let allFiles = [];
let deletedFiles = [];
let searchDone = false;
let isWaitingForUpload = false;
let currentSlot = null;
let season = '';
let style = '';

const dom = {
    fileListIMG: document.getElementById('fileListIMG'),
    fileListSKETCH: document.getElementById('fileListSKETCH'),
    imageUpload: document.getElementById('imageUpload'),
    sketchUpload: document.getElementById('sketchUpload'),
    imageModal: document.getElementById('imageModal'),
    modalFilename: document.getElementById('modalFilename'),
    modalImage: document.getElementById('modalImage'),
    customer: document.getElementById('customer'),
    qtycust: document.getElementById('qtycust'),
    txndate: document.getElementById('txndate'),
    remark: document.getElementById('remark'),
    status: document.getElementById('status'),
    typeimg: document.getElementById('typeimg'),
    typesketch: document.getElementById('typesketch'),
    btnInsert: document.getElementById('btn-insert'),
    btnDelete: document.getElementById('btn-delete'),
    imgBoxes: [],
    sketchBoxes: []
};

document.addEventListener('DOMContentLoaded', () => {
    dom.imgBoxes = document.querySelectorAll('.img-grid .upload-box');
    dom.sketchBoxes = document.querySelectorAll('.sketch-grid .upload-box');

    // console.log('IMG boxes:', dom.imgBoxes.length);
    // console.log('SKETCH boxes:', dom.sketchBoxes.length);

    initUploadBoxes('.img-grid .upload-box');
    initUploadBoxes('.sketch-grid .upload-box');

    renderAll();
});

function formatTxnDate(dateValue = new Date()) {
    const d = new Date(dateValue);
    if (isNaN(d)) return '';

    const day = String(d.getDate()).padStart(2, '0');

    const monthNames = [
        'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
        'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'
    ];
    const month = monthNames[d.getMonth()];

    const year = String(d.getFullYear()).slice(-2);

    return `${day}-${month}-${year}`;
}

function resetSearchState() {
    rows1 = [];
    rows2 = [];
    rows3 = [];
    dbFilesArray = [];
    filesArray = [];
    dbOriginalFiles = [];
    allFiles = [];
    deletedFiles = [];
    searchDone = false;
    if (dom.fileListIMG) dom.fileListIMG.innerHTML = '';
    if (dom.fileListSKETCH) dom.fileListSKETCH.innerHTML = '';
    resetUploadBoxes();
    renderAll();
}

function showButtons() {
    dom.btnInsert.style.display = 'block';
    dom.btnDelete.style.display = 'block';
}

const seasonInput = document.getElementById('season');
seasonInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') onrun();
});
const styleInput = document.getElementById('style');
styleInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') onrun();
});

function resetUploadBoxes() {
    document.querySelectorAll('.upload-box').forEach(box => {
        box.style.backgroundImage = '';
        box.style.backgroundSize = '';
        box.style.backgroundPosition = '';
        box.querySelector('span').style.display = 'flex';

        const removeBtn = box.querySelector('.remove-btn');
        if (removeBtn) removeBtn.style.display = 'none';
    });
}

async function onrun() {
    const style = document.getElementById('style').value.trim().toUpperCase();
    const season = document.getElementById('season').value.trim().toUpperCase();

    if (!style || !season) {
        Swal.fire('ไม่พบข้อมูล', 'ตรวจสอบ Style และ Season', 'error');
        return;
    }

    await run(style, season);
}

async function run(style, season) {
    resetSearchState();

    try {
        const res = await fetch(`/data?PSTYLE=${encodeURIComponent(style)}&PSEASON=${encodeURIComponent(season)}`);
        const { data1 = [], data2 = [], data3 = [] } = await res.json();

        rows1 = data1;
        rows2 = data2;
        rows3 = data3;

        // dom.txndate.value = formatTxnDate();
        if (!rows1.length) {
            Swal.fire('ไม่พบข้อมูล', 'ตรวจสอบ Style และ Season', 'error');
            return;
        }

        showButtons();

        if (rows2.length) {
            loadFromDatabase();

            renderAll();
        }

        searchDone = true;
        setHeader();

    } catch (err) {
        console.error(err);
        Swal.fire('เกิดข้อผิดพลาด', err.message, 'error');
    }
}

function setHeader() {
    document.getElementById('customer').value = rows1[0]?.CUSTOMER || '';
    document.getElementById('qtycust').value = rows1[0]?.QTYCUST || '';

    const txnInput = document.getElementById('txndate');

    if (rows3?.length && rows3[0]?.TXNDATE) {
        txnInput.value = formatTxnDate(rows3[0].TXNDATE);
    } else {
        txnInput.value = formatTxnDate();
        // console.log(formatTxnDate());
    }

    document.getElementById('remark').value = rows3[0]?.REMARK || '';
    document.getElementById('status').value = rows3[0]?.STATUS ?? 'A';
}

function refreshFileNames() {
    if (!rows1.length) return;

    const { CUSTOMER, SEASON, STYLE } = rows1[0];

    let imgCounter = 0;
    let sketchCounter = 0;

    allFiles.forEach(file => {
        if (file.fromDB && !file.isRemoved) {
            if (file.type === 'IMG') {
                imgCounter = Math.max(imgCounter, file.itemNo || 0);
            } else if (file.type === 'SKETCH') {
                sketchCounter = Math.max(sketchCounter, file.itemNo || 0);
            }
        }
    });

    imgCounter++;
    sketchCounter++;

    allFiles.forEach(file => {
        if (file.fromDB) return; 

        let idx = '';
        if (file.type === 'IMG') {
            idx = String(imgCounter++).padStart(5, '0');
        } else if (file.type === 'SKETCH') {
            idx = String(sketchCounter++).padStart(5, '0');
        }

        file.newName = `${CUSTOMER}-${SEASON}-${STYLE}-${idx}.jpg`;
        file.itemNo = parseInt(idx); 
    });

    if (dom.fileListIMG) dom.fileListIMG.innerHTML = '';
    if (dom.fileListSKETCH) dom.fileListSKETCH.innerHTML = '';

    const olIMG = document.createElement('ol');
    const olSKETCH = document.createElement('ol');

    allFiles.forEach(file => {
        if (file.isRemoved) return; 

        const name = file.newName || file.fileName;
        const li = document.createElement('li');
        li.textContent = name;

        if (file.type === 'IMG') {
            olIMG.appendChild(li);
        } else if (file.type === 'SKETCH') {
            olSKETCH.appendChild(li);
        }
    });

    if (olIMG.children.length) dom.fileListIMG?.appendChild(olIMG);
    if (olSKETCH.children.length) dom.fileListSKETCH?.appendChild(olSKETCH);
}

function loadFromDatabase() {
    if (!rows2 || !rows2.length) return;

    allFiles = [];

    if (dom.fileListIMG) dom.fileListIMG.innerHTML = '';
    if (dom.fileListSKETCH) dom.fileListSKETCH.innerHTML = '';

    const olIMG = document.createElement('ol');
    const olSKETCH = document.createElement('ol');

    rows2.forEach(row => {
        const slot = row.ITEMNO - 1;

        const file = {
            fromDB: true,
            type: row.TYPE,
            itemNo: row.ITEMNO,
            slot: slot,
            fileName: row.FILENAME,
            IMAGE_URL: row.IMAGE_URL
        };

        allFiles.push(file);

        const li = document.createElement('li');
        li.textContent = row.FILENAME;

        if (row.TYPE === 'IMG') {
            olIMG.appendChild(li);
        } else if (row.TYPE === 'SKETCH') {
            olSKETCH.appendChild(li);
        }
    });

    if (dom.fileListIMG && olIMG.children.length) {
        dom.fileListIMG.appendChild(olIMG);
    }

    if (dom.fileListSKETCH && olSKETCH.children.length) {
        dom.fileListSKETCH.appendChild(olSKETCH);
    }

    // console.log('allFiles from DB:', allFiles);
}

function createFileListItem(name) {
    const li = document.createElement('li');
    li.textContent = name;
    return li;
}

function initUploadBoxes(selector) {
    document.querySelectorAll(selector).forEach(box => {
        if (box.querySelector('.remove-btn')) return;

        const btn = document.createElement('button');
        btn.className = 'remove-btn';
        btn.textContent = '×';
        btn.style.display = 'none';

        btn.addEventListener('click', e => {
            e.stopPropagation();
        });

        box.appendChild(btn);
    });
}

function onRemoveBox(type, slot) {
    const file = allFiles.find(
        f => f.type === type && f.slot === slot
    );
    if (!file) return;

    if (file.fromDB) {
        file.isRemoved = true;
    } else {
        allFiles = allFiles.filter(
            f => !(f.type === type && f.slot === slot)
        );
    }

    renderAll();
    refreshFileNames();
}

dom.imageUpload.addEventListener('change', () => {
    handleUpload(dom.imageUpload.files, 'IMG');
    dom.imageUpload.value = '';
});

dom.sketchUpload.addEventListener('change', () => {
    handleUpload(dom.sketchUpload.files, 'SKETCH');
    dom.sketchUpload.value = '';
});

function handleUpload(fileList, type) {
    if (currentSlot === null) return;

    let slot = currentSlot;
    const maxSlot = 4;

    [...fileList].forEach(file => {
        if (slot >= maxSlot) return;

        const existingDB = allFiles.find(
            f =>
                f.type === type &&
                f.slot === slot &&
                f.fromDB === true
        );

        if (existingDB) {
            existingDB.file = file;
            existingDB.fromDB = false;
            existingDB.isReplace = true;
            existingDB.replaceItemNo = existingDB.itemNo;
            existingDB.isRemoved = false;
        } else {
            allFiles.push({
                fromDB: false,
                file,
                type,
                slot,
                itemNo: slot + 1
            });
        }

        slot++;
    });

    currentSlot = null;
    renderAll();
    refreshFileNames();
}

function renderAll() {
    renderByType('IMG', dom.imgBoxes);
    renderByType('SKETCH', dom.sketchBoxes);
}

function renderByType(type, boxes) {

    boxes.forEach((box, idx) => {
        box.onclick = null;
        box.style.backgroundImage = 'none';
        box.style.backgroundSize = '';
        box.style.backgroundPosition = '';
        box.dataset.slot = idx;

        const span = box.querySelector('span');
        if (span) span.style.display = 'flex';

        const removeBtn = box.querySelector('.remove-btn');
        if (removeBtn) removeBtn.style.display = 'none';

        const fileInSlot = allFiles.find(
            f =>
                f.type === type &&
                f.slot === idx &&
                !f.isRemoved
        );

        if (fileInSlot) {
            let imageSrc = '';

            if (fileInSlot.fromDB) {
                imageSrc = fileInSlot.IMAGE_URL + '?t=' + Date.now();
            } else {
                imageSrc = URL.createObjectURL(fileInSlot.file); 
            }

            box.style.backgroundImage = `url(${imageSrc})`;
            box.style.backgroundSize = 'cover';
            box.style.backgroundPosition = 'center';

            if (span) span.style.display = 'none';
            if (removeBtn) removeBtn.style.display = 'block';

            box.onclick = () => {
                openModal(
                    imageSrc,
                    fileInSlot.newName || fileInSlot.fileName || fileInSlot.file?.name || ''
                );
            };

            if (removeBtn) {
                removeBtn.onclick = e => {
                    e.stopPropagation();
                    onRemoveBox(type, idx);
                };
            }
        } else {
            box.onclick = () => {
                if (!searchDone) {
                    Swal.fire('กรุณาค้นหาข้อมูลก่อน');
                    return;
                }
                currentSlot = idx;
                type === 'IMG'
                    ? dom.imageUpload.click()
                    : dom.sketchUpload.click();
            };
        }
    });
}

function openModal(src, filename = '') {
    const modal = dom.imageModal;
    const img = dom.modalImage;
    const title = dom.modalFilename;
    const hint = document.getElementById('modalHint');

    img.onload = () => {
        const imgRect = img.getBoundingClientRect();
        const modalRect = modal.getBoundingClientRect();

        const baseTop = imgRect.bottom - modalRect.top + 8;

        title.style.top = `${baseTop}px`;
        title.style.left = '50%';
        title.style.transform = 'translateX(-50%)';

        hint.style.top = `${baseTop + 26}px`;
        hint.style.left = '50%';
        hint.style.transform = 'translateX(-50%)';
    };

    // console.log('src =', src);
    img.src = src;
    title.textContent = filename;
    modal.style.display = 'flex';
}

dom.imageModal.onclick = e => {
    if (e.target === dom.imageModal) {
        dom.imageModal.style.display = 'none';
    }
};

async function insertData() {
    if (!rows1.length) return alert('กรุณาค้นหาก่อนบันทึก');

    const formData = new FormData();
    formData.append('STYLE', rows1[0].STYLE);
    formData.append('CUSTOMER', rows1[0].CUSTOMER);
    formData.append('SEASON', rows1[0].SEASON);
    formData.append('QTYCUST', dom.qtycust.value);
    formData.append('TXNDATE', dom.txndate.value);
    formData.append('REMARK', document.getElementById('remark').value);
    formData.append('STATUS', document.getElementById('status').value);

    allFiles.forEach(f => {
        if (!(f.file instanceof File)) return;

        formData.append(`images[${f.type}]`, f.file);
        formData.append('itemNo[]', f.itemNo);

        if (f.isReplace && f.replaceItemNo) {
            formData.append('replaceItemNo[]', f.replaceItemNo);
        }
    });

    //formData.append('deletedFiles', JSON.stringify(deletedDBFiles));

    try {
        const res = await fetch('/insert', { method: 'POST', body: formData });
        const result = await res.json();

        if (res.ok) {
            Swal.fire(
                'บันทึกสำเร็จ',
                `เพิ่ม ${result.inserted || 0} | แก้ไข ${result.updated || 0}`,
                'success'
            ).then(() => location.reload());
        } else {
            Swal.fire('เกิดข้อผิดพลาด', result.error, 'error');
        }
    } catch (err) {
        console.error(err);
        Swal.fire('เกิดข้อผิดพลาด', err.message, 'error');
    }
}

function DeleteData() {
    if (!rows2.length) {
        Swal.fire({
            icon: 'warning',
            title: 'ไม่พบไฟล์'
        });
        return;
    }

    const ImgItems = rows2.filter(r => r.TYPE === 'IMG');
    const SketchItems = rows2.filter(r => r.TYPE === 'SKETCH');

    function renderItems(items) {
        return items.map(file => {
            if (!file.IMAGE_URL) return '';

            return `
            <div style="
                display:flex;
                align-items:flex-start;
                margin-bottom:15px;
                padding-bottom:15px;
                border-bottom:1px solid #e0e0e0;
            ">
                <img src="${file.IMAGE_URL}" style="
                    width:170px;
                    height: 150px;
                    object-fit:contain;
                    background:#f5f5f5;
                    border:1px solid #ddd;
                ">

                <div style="margin-left:12px;">
                    <p style="margin:0; font-weight:bold;">
                        ${file.ITEMNO}. ${file.FILENAME}
                    </p>
                    <p style="margin:0; font-size:0.9em; color:#555;">
                        TYPE : ${file.TYPE}
                    </p>
                </div>
                <button
                    class="btn-swal-delete"
                    onclick="onDeleteFile(${file.ITEMNO}, '${file.TYPE}')"
                    style="margin-left:auto; align-self:flex-start;">
                    <i class="fa-solid fa-xmark"></i> Delete
                </button>
            </div>
            `;
        }).join('');
    }

    const imagesHTML = `
        <div style="display:flex;">

                    <div style="flex:1; padding-right:20px;">

                <div style="
                    display:flex;
                    align-items:center;
                    justify-content:space-between;
                    margin-bottom:15px;
                ">
                    <h4 style="
                        margin:0;
                        font-weight:bold;
                        padding-right:250px;
                    ">
                        Type Images :
                    </h4>

                    <button
                        class="btn-swal-delete btn-swal-delete-all"
                        onclick="onDeleteAllFiles('IMG')"
                    >
                        <i class="fa-solid fa-trash"></i> Delete All Type
                    </button>
                </div>

              ${renderItems(ImgItems)}
            </div>

           <div style="
                width:1px;
                background:#ccc;
                align-self:stretch;
                margin:0 15px;
            "></div>

            <div style="flex:1; padding-right:20px;">

                <div style="
                    display:flex;
                    align-items:center;
                    justify-content:space-between;
                    margin-bottom:15px;
                ">
                    <h4 style="
                        margin:0;
                        font-weight:bold;
                        padding-right: 250px;
                    ">
                        Type Sketchs :
                    </h4>

                    <button
                        class="btn-swal-delete btn-swal-delete-all"
                        onclick="onDeleteAllFiles('SKETCH')"
                    >
                        <i class="fa-solid fa-trash"></i> Delete All Type
                    </button>
                </div>

                ${renderItems(SketchItems)}
            </div>
        </div>
    `;

    Swal.fire({
        width: 1200,
        heightAuto: false,
        html: imagesHTML,
        customClass: {
            popup: 'my-popup'
        }
    });
}

function onDeleteFile(itemNo, type) {
    const file = rows2.find(
        r => r.ITEMNO === itemNo && r.TYPE === type
    );
    if (!file) {
        Swal.fire({
            icon: 'error',
            title: 'ไม่พบข้อมูลไฟล์'
        });
        return;
    }

    Swal.fire({
        icon: 'warning',
        title: 'ยืนยันการลบ',
        text: `ต้องการลบ Itemno ${itemNo}, ภาพ ${type} ใช่หรือไม่`,
        showCancelButton: true,
        confirmButtonText: 'ลบ',
        cancelButtonText: 'ยกเลิก'
    }).then(async (result) => {
        if (!result.isConfirmed) return;

        try {
            const res = await fetch('/delete', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    ITEMNO: file.ITEMNO,
                    STYLE: file.STYLE,
                    CUSTOMER: file.CUSTOMER,
                    SEASON: file.SEASON,
                    FILEPATH: file.FILEPATH,
                    TYPE: type
                })
            });

            const data = await res.json();

            if (res.ok && data.success) {

                rows2 = rows2.filter(
                    r => !(r.ITEMNO === itemNo && r.TYPE === type)
                );

                DeleteData();

                Swal.fire({
                    icon: 'success',
                    title: 'ลบสำเร็จ',
                    text: `ITEMNO ${itemNo} (TYPE ${type}) ถูกลบเรียบร้อย`
                });

            } else {
                Swal.fire({
                    icon: 'error',
                    title: 'เกิดข้อผิดพลาด',
                    text: data.error || 'ไม่สามารถลบได้'
                });
            }

            await onrun(style, season);

        } catch (err) {
            console.error(err);
            Swal.fire({
                icon: 'error',
                title: 'เกิดข้อผิดพลาด',
                text: err.message
            });
        }
    });
}

function onDeleteAllFiles(type) {
    if (!rows2.length) return;

    const { STYLE, CUSTOMER, SEASON } = rows2[0];

    Swal.fire({
        icon: 'warning',
        title: 'ยืนยันการลบทั้งหมด',
        text: `ต้องการลบรูป Type  ${type} ทั้งหมดใช่หรือไม่`,
        showCancelButton: true,
        confirmButtonText: 'ลบทั้งหมด',
        cancelButtonText: 'ยกเลิก'
    }).then(async (result) => {
        if (!result.isConfirmed) return;

        try {
            const res = await fetch('/delete-all', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    STYLE,
                    CUSTOMER,
                    SEASON,
                    TYPE: type
                })
            });

            const data = await res.json();

            if (res.ok && data.success) {
                rows2 = [];
                Swal.fire('สำเร็จ', 'ลบไฟล์ทั้งหมดเรียบร้อย', 'success');
            } else {
                Swal.fire('ผิดพลาด', data.error || 'ไม่สามารถลบได้', 'error');
            }

            await onrun(style, season);
        } catch (err) {
            Swal.fire('ผิดพลาด', err.message, 'error');
        }
    });
}