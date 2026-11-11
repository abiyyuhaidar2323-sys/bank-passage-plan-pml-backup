/* @ts-self-types="./fieldglass_wasm.d.ts" */

/**
 * A field decoded to draw, from `Handle.decodeDisplay`, owned by the
 * caller (#1082).
 *
 * Deliberately not a `FieldHandle`: above reduction zero its values are a
 * wavelet low-pass on a derived grid, so it has no `values()`, `stats()` or
 * `mask()` to measure with, and the calls that measure (`probe`, `contours`,
 * `combine`, the shader accessors) take a `FieldHandle` only. Its `reduction()`
 * is what a `FieldHandle` lacks, so neither class is assignable to the other in
 * TypeScript. Free it when you are done. `DisplayFieldHandle` in JavaScript.
 */
export class DisplayFieldHandle {
    static __wrap(ptr) {
        const obj = Object.create(DisplayFieldHandle.prototype);
        obj.__wbg_ptr = ptr;
        DisplayFieldHandleFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        DisplayFieldHandleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_displayfieldhandle_free(ptr, 0);
    }
    /**
     * Release the field's memory now: the same as `free()`, and as `[Symbol.dispose]`, so
     * `using` releases it at the end of its block (#1073). Any call on it
     * afterwards throws, except `close()` itself, which is harmless twice.
     */
    close() {
        wasm.displayfieldhandle_close(this.__wbg_ptr);
    }
    /**
     * Where the field sits: above reduction zero, the **derived** grid (every
     * `2^reduction`-th point of the message's), never the message's own.
     * @returns {Georef}
     */
    georef() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.displayfieldhandle_georef(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Grid columns: `ceil(ni / 2^reduction)` of the message's.
     * @returns {number}
     */
    ni() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.displayfieldhandle_ni(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return r0 >>> 0;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Grid rows: `ceil(nj / 2^reduction)` of the message's.
     * @returns {number}
     */
    nj() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.displayfieldhandle_nj(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return r0 >>> 0;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The parameter's name, as `FieldHandle.parameter`.
     * @returns {string | null}
     */
    parameter() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.displayfieldhandle_parameter(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * How many wavelet levels were discarded: `0` is the message's own field.
     * @returns {number}
     */
    reduction() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.displayfieldhandle_reduction(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return r0;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * As `FieldHandle.truncation`; only a reduction-zero field has one.
     * @returns {SpectralTruncation | null}
     */
    truncation() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.displayfieldhandle_truncation(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The parameter's units, as `FieldHandle.units`.
     * @returns {string | null}
     */
    units() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.displayfieldhandle_units(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
}
if (Symbol.dispose) DisplayFieldHandle.prototype[Symbol.dispose] = DisplayFieldHandle.prototype.free;

/**
 * One decoded field, owned by the caller. `FieldHandle` in JavaScript.
 */
export class FieldHandle {
    static __wrap(ptr) {
        const obj = Object.create(FieldHandle.prototype);
        obj.__wbg_ptr = ptr;
        FieldHandleFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        FieldHandleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_fieldhandle_free(ptr, 0);
    }
    /**
     * Release the field's memory now: the same as `free()`, and as `[Symbol.dispose]`, so
     * `using` releases it at the end of its block (#1073). Any call on it
     * afterwards throws, except `close()` itself, which is harmless twice.
     */
    close() {
        wasm.fieldhandle_close(this.__wbg_ptr);
    }
    /**
     * `"f32"` or `"f64"` — which typed array `FieldHandle.values` returned.
     * @returns {"f32" | "f64"}
     */
    dtype() {
        let deferred2_0;
        let deferred2_1;
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.fieldhandle_dtype(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            var r3 = getDataViewMemory0().getInt32(retptr + 4 * 3, true);
            var ptr1 = r0;
            var len1 = r1;
            if (r3) {
                ptr1 = 0; len1 = 0;
                throw takeObject(r2);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
            wasm.__wbindgen_export4(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * Where the field sits on the Earth: `kind`, `boundsLonlat`, `proj4`,
     * `affine`, `periodicX`, `scan`.
     * @returns {Georef}
     */
    georef() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.fieldhandle_georef(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * One byte per cell: `1` present, `0` absent. A separate array rather than
     * `NaN` in the values, because `isnan()` is unreliable on some mobile GPUs
     * and a `NaN` poisons linear filtering in a texture.
     * @returns {Uint8Array}
     */
    mask() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.fieldhandle_mask(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Grid columns (west-to-east point count of one row).
     * @returns {number}
     */
    ni() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.fieldhandle_ni(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return r0 >>> 0;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Grid rows. `values()` is `ni * nj` long, row-major.
     * @returns {number}
     */
    nj() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.fieldhandle_nj(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return r0 >>> 0;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The parameter's name, e.g. `"Temperature"`. When no table in the crate
     * resolves the message's parameter codes, this is `Parameter <codes>`
     * naming the codes that went unresolved — `Parameter 209/10/0` for GRIB2,
     * `Parameter 98/128/210` for GRIB1. See `fieldglass::api::Field` for the
     * contract in full (#633). `null` for a GRIB2 product template that
     * carries no parameter codes (#775).
     * @returns {string | null}
     */
    parameter() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.fieldhandle_parameter(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * `{ min, max, validCount }` over the present cells.
     * @returns {Stats}
     */
    stats() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.fieldhandle_stats(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * `{ declared, truncatedTo }` when the values are a spectral field
     * band-limited to what the grid carries, below the truncation the message
     * declares (#637); `null` otherwise. Show it beside the field —
     * "shown at T359 of T7999" — since the map is smoother than the file, and
     * read a point's full-detail value with `Handle.probeFullDetail`.
     * @returns {SpectralTruncation | null}
     */
    truncation() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.fieldhandle_truncation(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The parameter's units as the originating table states them, e.g.
     * `"K"`. `null` when the parameter did not resolve, the table states no
     * units for it, or the array's attributes state none (#775).
     * @returns {string | null}
     */
    units() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.fieldhandle_units(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The values, as a `Float32Array` or a `Float64Array` depending on what
     * the source supports — see the `dtype` accessor. A copy: the array does
     * not alias linear memory.
     * @returns {Float32Array | Float64Array}
     */
    values() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.fieldhandle_values(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
}
if (Symbol.dispose) FieldHandle.prototype[Symbol.dispose] = FieldHandle.prototype.free;

/**
 * An open file. Holds the bytes and the parsed message index, nothing else.
 */
export class Handle {
    static __wrap(ptr) {
        const obj = Object.create(Handle.prototype);
        obj.__wbg_ptr = ptr;
        HandleFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        HandleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_handle_free(ptr, 0);
    }
    /**
     * Which of the two ways this container is addressed: `"messages"` or
     * `"variables"`.
     *
     * **Ask this first.** GRIB is a stream of self-describing messages, so an
     * index is the whole address and `Handle.count`, `Handle.message`
     * and `Handle.decode` are the calls. NetCDF holds named variables over
     * shared dimensions, so a field is a variable, two of its axes, and where
     * you are standing on the rest — `Handle.variables`,
     * `Handle.dimensions` and `decodeSlice`. Asking one mode's
     * question of the other throws `wrong_addressing` naming the call to make
     * instead, rather than an index error that would blame the number when the
     * question was wrong.
     * @returns {Addressing}
     */
    addressing() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_addressing(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Release the file and its parsed index now: the same as `free()`, and as `[Symbol.dispose]`, so
     * `using` releases it at the end of its block (#1073). Any call on it
     * afterwards throws, except `close()` itself, which is harmless twice.
     */
    close() {
        wasm.handle_close(this.__wbg_ptr);
    }
    /**
     * Combine two aligned fields element by element — the difference map and
     * its siblings (#579).
     *
     * `op` is one of the `value` tags `combine_ops` reports. The result is a
     * field like any other, on **A's** placement, so `warp`, `palette`,
     * `render`, `probe` and `contours` all take it; it is yours, so free it.
     *
     * Throws `invalid_option` for an op this build does not know, and
     * `unsupported` when the two fields do not align cell for cell — the
     * message names which property differs.
     * @param {FieldHandle} a
     * @param {FieldHandle} b
     * @param {string} op
     * @returns {FieldHandle}
     */
    combine(a, b, op) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(a, FieldHandle);
            _assertClass(b, FieldHandle);
            const ptr0 = passStringToWasm0(op, wasm.__wbindgen_export, wasm.__wbindgen_export2);
            const len0 = WASM_VECTOR_LEN;
            wasm.handle_combine(retptr, this.__wbg_ptr, a.__wbg_ptr, b.__wbg_ptr, ptr0, len0);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return FieldHandle.__wrap(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Isolines in fractional grid coordinates, which are not canvas pixels:
     * draw index `(i, j)` at `(i + 0.5, j + 0.5)` on the `render` raster, with
     * the row mirrored (`y = height - j - 0.5`) when `render` flipped it. The
     * `Isoline` type has the detail. An empty `levels` asks for a
     * nice set spanning the color range `options` chooses: `{ min?, max?,
     * center?, scale? }`, the range half of the options `render` takes, so
     * pass the same values and the isolines follow the colors (#1155). A
     * range `render` would refuse throws the same `invalid_option`, with
     * `e.rangeRefusal`.
     * @param {FieldHandle} field
     * @param {Float64Array} levels
     * @param {ContourOptions | null} [options]
     * @returns {Isoline[]}
     */
    contours(field, levels, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(field, FieldHandle);
            const ptr0 = passArrayF64ToWasm0(levels, wasm.__wbindgen_export);
            const len0 = WASM_VECTOR_LEN;
            wasm.handle_contours(retptr, this.__wbg_ptr, field.__wbg_ptr, ptr0, len0, addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * How many messages the file holds. Zero for a variable container.
     * @returns {number}
     */
    count() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_count(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return r0 >>> 0;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Decode one message to **draw**, at a reduced resolution: `options` is
     * `{ reduction?: number, dtype?: "auto" | "f32" | "f64" }` (#1082).
     *
     * `reduction` discards that many of a JPEG 2000 message's finest wavelet
     * levels, so `1` decodes a field half the size on each axis in about a
     * quarter of the time. The values are then a low-pass the file does not
     * hold, on every `2^reduction`-th point of its grid, so this returns a
     * `DisplayFieldHandle` and not a `FieldHandle`: `renderDisplay`,
     * `warpDisplay` and `paletteDisplay` take it, and `probe`, `contours`,
     * `combine` and the shader accessors do not, which TypeScript checks. Its
     * `georef()` is the derived grid. For the numbers, call `decode`.
     *
     * `reduction: 0` (the default) is `decode`'s field, for any message. Above
     * zero, a message with no coarse field (GRIB1, a packing other than JPEG
     * 2000, a bitmap, a reduced grid, or a grid family with no coarse grid)
     * throws `unsupported`; ask again at `0`. Free the field when you are done.
     * @param {number} index
     * @param {DisplayDecodeOptions | null} [options]
     * @returns {DisplayFieldHandle}
     */
    decodeDisplay(index, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_decodeDisplay(retptr, this.__wbg_ptr, index, addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return DisplayFieldHandle.__wrap(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * One line through a variable: its values along `line.alongDim`, every
     * other axis held at `line.sliceIndices` (#172). `options` is `{ dtype?:
     * "auto" | "f32" | "f64" }`.
     *
     * The profile or time series a viewer plots beside a map when a user clicks
     * a cell. `line` is `{ variable, alongDim, sliceIndices }`, and
     * `sliceIndices` names a position on every axis, the one being read along
     * included and ignored — so a page passes the vector it already holds for
     * the slice on screen, with the clicked cell written into its two
     * horizontal positions.
     *
     * Returned as a plain object rather than a class with typed-array accessors,
     * as `decodeSlice`'s field is: a line is one axis long, so there is no large
     * buffer to hand over without copying. `values` is `{ dtype, data }`, read
     * `mask` before a value, and `coordinates` is absent when the axis has none.
     *
     * Throws `wrong_addressing` for a message stream, `no_such_message` for a
     * variable past the list, and `invalid_option` for an axis the variable does
     * not have, a `sliceIndices` of the wrong length, an index past its axis, or
     * a key the object does not take.
     * @param {LineRequest} line
     * @param {DecodeOptions | null} [options]
     * @returns {Line}
     */
    decodeLine(line, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_decodeLine(retptr, this.__wbg_ptr, addHeapObject(line), addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Decode one 2-D slice of a variable into the same field
     * `Handle.decode` returns.
     *
     * `slice` is `{ variable, yDim, xDim, sliceIndices }`: the `index` a
     * `variables()` entry carries, two positions in that variable's own
     * `dims` for the image axes, and **one entry per dimension** in
     * `sliceIndices`, in the same declared order — so `sliceIndices[d]` is
     * always the position on `dims[d]`, and the two image entries are ignored
     * rather than absent. A wrong length throws `invalid_option` rather than
     * being guessed: silently defaulting the unstated axes to zero is how a
     * viewer shows the first time step and labels it the last. So does a key
     * the object does not take, such as a misspelt `sliceIndex`.
     *
     * The field that comes back is not special. `render`, `probe`, `contours`,
     * `combine`, `warp` and `palette` take it exactly as they take a decoded
     * message, which is why the addressing split stops here.
     * @param {SliceRequest} slice
     * @param {DecodeOptions | null} [options]
     * @returns {FieldHandle}
     */
    decodeSlice(slice, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_decodeSlice(retptr, this.__wbg_ptr, addHeapObject(slice), addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return FieldHandle.__wrap(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Decode one message. `options` is `{ dtype?: "auto" | "f32" | "f64" }`.
     *
     * The returned field is yours; free it when you are done. For a map drawn
     * coarser than the file, see `Handle.decodeDisplay`.
     * @param {number} index
     * @param {DecodeOptions | null} [options]
     * @returns {FieldHandle}
     */
    decode(index, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_decode(retptr, this.__wbg_ptr, index, addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return FieldHandle.__wrap(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The dataset's shared dimensions, in the order the file declares them.
     *
     * Shared is the point: two variables naming the same dimension are on the
     * same axis, so a page offers one time slider for a file rather than one
     * per variable. Empty for a message container.
     * @returns {DimensionInfo[]}
     */
    dimensions() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_dimensions(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * `"grib1"`, `"grib2"`, `"netcdf"` or, from `openStore`, `"zarr"`.
     * @returns {SourceFormat}
     */
    format() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_format(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The arrays the file holds and this build will not read, each with the
     * reader's reason and a `cause` code to word it by (#709, #1129). Empty
     * for a message container.
     * @returns {LeftOutArray[]}
     */
    leftOut() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_leftOut(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * One message's metadata, built on demand.
     *
     * Lazy on purpose: a thousand-message file should not serialize a thousand
     * of these to open. Ask for the ones you are going to show.
     * @param {number} index
     * @returns {MessageInfo}
     */
    message(index) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_message(retptr, this.__wbg_ptr, index);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * `Handle.palette` for a field from `Handle.decodeDisplay`, with
     * its automatic range taken from `fullStats`: the `stats()` of the same
     * message from `decode`, held from an earlier full decode (#1082).
     *
     * Never from the display field's own values, which a wavelet low-pass
     * moves: a map drawn at any reduction colors a value as the full map
     * does. `fullStats` may be `null` when `min` and `max` are both given.
     * Throws `invalid_option` when an end is left to the data and `fullStats`
     * is `null`, states no range over a field with present cells, or is not a
     * range. `range` is the one `Handle.renderDisplay` reports, with the
     * display field's cells counted.
     * @param {DisplayFieldHandle} field
     * @param {Stats | null} fullStats
     * @param {PaletteOptions | null} [options]
     * @returns {{ lut: Uint8Array; t0: number; t1: number; span: number; scale: "linear" | "log10"; maskedRgba: Uint8Array; range: ColorRange }}
     */
    paletteDisplay(field, fullStats, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(field, DisplayFieldHandle);
            wasm.handle_paletteDisplay(retptr, this.__wbg_ptr, field.__wbg_ptr, addHeapObject(fullStats), addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The color decision as data: `{ lut, t0, t1, span, scale, maskedRgba,
     * range }`.
     *
     * `lut` is 256 RGBA entries with any reversal already applied — the CPU
     * painter's own table. Upload it as a 256 × 1 `RGBA8` texture sampled
     * `NEAREST` and pair it with `glsl_snippet`.
     *
     * The domain is chosen by the rule both hosts follow (#1155): a `min` or
     * `max` left out comes from the field's present cells. A range that does
     * not hold — inverted, zero-width, not finite, or a log10 minimum at or
     * below zero — throws `invalid_option` with `e.rangeRefusal` set. A field
     * with no present cell and no manual range is not refused: every cell is
     * masked, and the domain is a placeholder no cell reads.
     *
     * `range` is the `ColorRange` the palette spans, the one `Handle.render`
     * reports for the same field and options, counts included (#1156): its two
     * ends in data units (unlogged under log10, where `t0`/`t1` are logged),
     * which ends were given, the center, and how many present cells fall
     * below and above it and take an end's color. Label a legend from it.
     * Counting costs one pass over the field.
     * @param {FieldHandle} field
     * @param {PaletteOptions | null} [options]
     * @returns {{ lut: Uint8Array; t0: number; t1: number; span: number; scale: "linear" | "log10"; maskedRgba: Uint8Array; range: ColorRange }}
     */
    palette(field, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(field, FieldHandle);
            wasm.handle_palette(retptr, this.__wbg_ptr, field.__wbg_ptr, addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The full-detail value of message `index` at the cell a probe at
     * `(lat, lon)` lands on: `{ value, truncation }`, or `null` when the
     * message's decoded field already holds the file's values (every message
     * but a band-limited spectral one) or the point is off the grid (#637).
     * Decodes the coefficients each call: about a second at T7999.
     * @param {number} index
     * @param {number} lat
     * @param {number} lon
     * @returns {FullDetail | null}
     */
    probeFullDetail(index, lat, lon) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_probeFullDetail(retptr, this.__wbg_ptr, index, lat, lon);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Probe message `index` at one geographic point: `{ lat, lon, i, j, value,
     * fullDetail }`, or `null` off the grid (#637).
     *
     * `value` is what the decoded field shows at the cell, as `Handle.probe`
     * reads it. `fullDetail` is `null` except for a spectral message whose field
     * reports a `truncation()`: its values are the field band-limited to what
     * the 0.5° grid carries, and `fullDetail.value` is the full sum over every
     * wavenumber the file holds at the same cell node, with
     * `fullDetail.truncation` saying which two truncations the pair is. Show
     * both. This decodes the message on every call; a caller holding the field
     * should use `probe` and `probeFullDetail` instead.
     * @param {number} index
     * @param {number} lat
     * @param {number} lon
     * @returns {MessageProbe | null}
     */
    probeMessage(index, lat, lon) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_probeMessage(retptr, this.__wbg_ptr, index, lat, lon);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Sample one geographic point. `null` when the point is off the grid or
     * the family cannot place it — `null` rather than `undefined` for the
     * reason every absent value on this surface is (#574).
     * @param {FieldHandle} field
     * @param {number} lat
     * @param {number} lon
     * @returns {Probe | null}
     */
    probe(field, lat, lon) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(field, FieldHandle);
            wasm.handle_probe(retptr, this.__wbg_ptr, field.__wbg_ptr, lat, lon);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * `Handle.render` for a field from `Handle.decodeDisplay`: its own
     * `ni × nj` raster, colored over the range `Handle.paletteDisplay`
     * takes from `fullStats`, with `flipY` as `render` reads it. The same
     * `{ rgba, width, height, range }` back, the range counting the display
     * field's cells.
     * @param {DisplayFieldHandle} field
     * @param {Stats | null} fullStats
     * @param {PaletteOptions | null | undefined} options
     * @param {boolean} flipY
     * @returns {RenderedRaster}
     */
    renderDisplay(field, fullStats, options, flipY) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(field, DisplayFieldHandle);
            wasm.handle_renderDisplay(retptr, this.__wbg_ptr, field.__wbg_ptr, addHeapObject(fullStats), addHeapObject(options), flipY);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Paint a field to RGBA on the CPU — the fallback, and the oracle the
     * shader path is checked against.
     *
     * `flipY` composes with the message's own scan order rather than replacing
     * it, so `false` means **north up** and not "rows as stored": a grid
     * scanning south-to-north is flipped for you. Pass the user's own request
     * straight through; composing `georef().scan.jPositive` yourself would flip
     * twice.
     *
     * Returns `{ rgba, width, height, range }`: the RGBA bytes as a
     * `Uint8Array`, the field's `ni × nj`, and the `ColorRange` the cells
     * were colored over, with how many fell below and above it (#1156). The
     * Node addon's render reports the same ends and range source for the same
     * field and options. Its counts match only in the source projection: the
     * addon counts the pixels of the raster it warped to, and this counts the
     * field's cells.
     *
     * The range follows `Handle.palette`'s rule, and a field with no
     * present cell paints fully transparent rather than throwing, with a
     * `null` `usedMin` and `usedMax`.
     * @param {FieldHandle} field
     * @param {PaletteOptions | null | undefined} options
     * @param {boolean} flipY
     * @returns {RenderedRaster}
     */
    render(field, options, flipY) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(field, FieldHandle);
            wasm.handle_render(retptr, this.__wbg_ptr, field.__wbg_ptr, addHeapObject(options), flipY);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The mask an `R8` texture wants: the field's own mask with the cells the
     * palette's scale excludes also cleared. Equals `field.mask()` under a
     * linear scale; under `log10` it also drops the non-positive cells, which
     * is what keeps the GPU and the CPU painter agreeing about them.
     * @param {FieldHandle} field
     * @param {PaletteOptions | null} [options]
     * @returns {Uint8Array}
     */
    shaderMask(field, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(field, FieldHandle);
            wasm.handle_shaderMask(retptr, this.__wbg_ptr, field.__wbg_ptr, addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The field as an `R32F` texture wants it: transformed by the palette's
     * scale and **rebased by `t0`**, with the subtraction done in `f64`.
     *
     * Pass the same `options` you passed to `Handle.palette` — the palette
     * is 256 entries and rebuilding it costs nothing next to the field.
     * A shader that subtracts `t0` itself, in `f32`, loses the domain rather
     * than the result; see `fieldglass::shader`.
     * @param {FieldHandle} field
     * @param {PaletteOptions | null} [options]
     * @returns {Float32Array}
     */
    shaderValues(field, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(field, FieldHandle);
            wasm.handle_shaderValues(retptr, this.__wbg_ptr, field.__wbg_ptr, addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The arrays the file reads that no map can be drawn from, each with why
     * (#1129): text, a coordinate, fewer than two dimensions. With
     * `Handle.leftOut` and `Handle.variables`, every array once.
     * @returns {LeftOutArray[]}
     */
    undrawable() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_undrawable(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * The variables a caller can decode a slice of.
     *
     * Renderable ones only — a variable of fewer than two dimensions has no
     * raster to put on a map. Each carries the `index` `decodeSlice`
     * takes. Empty for a message container.
     * @returns {VariableInfo[]}
     */
    variables() {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_variables(retptr, this.__wbg_ptr);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Whether `u` and `v` are the two components of one vector, by the
     * parameter each names (#1049): `"recognized"`, `"swapped"` (a pair in
     * the wrong order), `"not_a_pair"`, or `"unknown"` when a field has no
     * name to read, such as a GRIB parameter no table names. The indices are
     * messages for GRIB and the `variables()` list for NetCDF and Zarr, whose
     * CF `standard_name`s are compared. Not a refusal: a page drawing arrows
     * from a pair that is not one says so beside them.
     * @param {number} u
     * @param {number} v
     * @returns {VectorPairing}
     */
    vectorPairing(u, v) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.handle_vectorPairing(retptr, this.__wbg_ptr, u, v);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * `Handle.warp` for a field from `Handle.decodeDisplay`, on the grid
     * it was decoded onto: the same options and the same object back. The
     * values are display values, as a warp's always are.
     * @param {DisplayFieldHandle} field
     * @param {WarpOptions | null} [options]
     * @returns {{ values: Float32Array; mask: Uint8Array; width: number; height: number; bounds: [number, number, number, number] }}
     */
    warpDisplay(field, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(field, DisplayFieldHandle);
            wasm.handle_warpDisplay(retptr, this.__wbg_ptr, field.__wbg_ptr, addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * Resample a field onto a geographic box without painting it.
     *
     * `options` is `{ bilinear?: boolean, bounds?: [latMin, latMax, lonMin,
     * lonMax], width?: number, height?: number }` — a window at a pixel size,
     * which is what a map view asks for (#465). Send `width` and `height`
     * together or not at all; one alone throws `invalid_option`, as does a
     * zero. With neither, the output is the source `ni × nj`, as before. A
     * grid nothing places throws `unsupported`, with `bounds` or without, as
     * the render path refuses it (#843).
     * @param {FieldHandle} field
     * @param {WarpOptions | null} [options]
     * @returns {{ values: Float32Array; mask: Uint8Array; width: number; height: number; bounds: [number, number, number, number] }}
     */
    warp(field, options) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            _assertClass(field, FieldHandle);
            wasm.handle_warp(retptr, this.__wbg_ptr, field.__wbg_ptr, addHeapObject(options));
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
            if (r2) {
                throw takeObject(r1);
            }
            return takeObject(r0);
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
}
if (Symbol.dispose) Handle.prototype[Symbol.dispose] = Handle.prototype.free;

/**
 * Every field-combine operation, in menu order: `[{ value, label }, …]`.
 *
 * What a Compare picker is built from. The list is
 * `fieldglass::combine_ops`'s, so this host and the VS Code one offer the
 * same operations under the same tags (#342) — and `value` is exactly what
 * `Handle.combine` takes back.
 * @returns {CombineOpInfo[]}
 */
export function combineOps() {
    try {
        const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
        wasm.combineOps(retptr);
        var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
        var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
        var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
        if (r2) {
            throw takeObject(r1);
        }
        return takeObject(r0);
    } finally {
        wasm.__wbindgen_add_to_stack_pointer(16);
    }
}

/**
 * The shader snippet a GPU host pastes into its own fragment program.
 *
 * One string, exported rather than described, so an app composes it and never
 * rewrites it. It lives in `fieldglass::shader` beside the function that
 * prepares the texture it reads, because the two only make sense together.
 * @returns {string}
 */
export function glslSnippet() {
    let deferred1_0;
    let deferred1_1;
    try {
        const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
        wasm.glslSnippet(retptr);
        var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
        var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
        deferred1_0 = r0;
        deferred1_1 = r1;
        return getStringFromWasm0(r0, r1);
    } finally {
        wasm.__wbindgen_add_to_stack_pointer(16);
        wasm.__wbindgen_export4(deferred1_0, deferred1_1, 1);
    }
}

/**
 * Open a container from its bytes. The format is detected from the bytes.
 *
 * The buffer is copied into linear memory; the caller may reuse or free its
 * own immediately.
 * @param {Uint8Array} bytes
 * @returns {Handle}
 */
export function open(bytes) {
    try {
        const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
        const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_export);
        const len0 = WASM_VECTOR_LEN;
        wasm.open(retptr, ptr0, len0);
        var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
        var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
        var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
        if (r2) {
            throw takeObject(r1);
        }
        return Handle.__wrap(r0);
    } finally {
        wasm.__wbindgen_add_to_stack_pointer(16);
    }
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg_Error_30c8987f7c2ed4e2: function(arg0, arg1) {
            const ret = Error(getStringFromWasm0(arg0, arg1));
            return addHeapObject(ret);
        },
        __wbg_Number_14af1003b8dd5ead: function(arg0) {
            const ret = Number(getObject(arg0));
            return ret;
        },
        __wbg_String_8564e559799eccda: function(arg0, arg1) {
            const ret = String(getObject(arg1));
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_export, wasm.__wbindgen_export2);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_boolean_get_5b446f51afd21013: function(arg0) {
            const v = getObject(arg0);
            const ret = typeof(v) === 'boolean' ? v : undefined;
            return isLikeNone(ret) ? 0xFFFFFF : ret ? 1 : 0;
        },
        __wbg___wbindgen_debug_string_4687d8d8c2017d52: function(arg0, arg1) {
            const ret = debugString(getObject(arg1));
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_export, wasm.__wbindgen_export2);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_in_92f62ee1427d9e49: function(arg0, arg1) {
            const ret = getObject(arg0) in getObject(arg1);
            return ret;
        },
        __wbg___wbindgen_is_function_1f9d30630b8b1d3d: function(arg0) {
            const ret = typeof(getObject(arg0)) === 'function';
            return ret;
        },
        __wbg___wbindgen_is_null_e343b7d08827ba72: function(arg0) {
            const ret = getObject(arg0) === null;
            return ret;
        },
        __wbg___wbindgen_is_object_3c45d4f2dde4e749: function(arg0) {
            const val = getObject(arg0);
            const ret = typeof(val) === 'object' && val !== null;
            return ret;
        },
        __wbg___wbindgen_is_string_90b56bc79aad6f6c: function(arg0) {
            const ret = typeof(getObject(arg0)) === 'string';
            return ret;
        },
        __wbg___wbindgen_is_undefined_8865fb403f8fe9d8: function(arg0) {
            const ret = getObject(arg0) === undefined;
            return ret;
        },
        __wbg___wbindgen_jsval_loose_eq_677f21e468d6b461: function(arg0, arg1) {
            const ret = getObject(arg0) == getObject(arg1);
            return ret;
        },
        __wbg___wbindgen_number_get_2e0e7dee9f701a71: function(arg0, arg1) {
            const obj = getObject(arg1);
            const ret = typeof(obj) === 'number' ? obj : undefined;
            getDataViewMemory0().setFloat64(arg0 + 8 * 1, isLikeNone(ret) ? 0 : ret, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, !isLikeNone(ret), true);
        },
        __wbg___wbindgen_string_get_0380ccaa2f57f0d9: function(arg0, arg1) {
            const obj = getObject(arg1);
            const ret = typeof(obj) === 'string' ? obj : undefined;
            var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_export, wasm.__wbindgen_export2);
            var len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_throw_41e9ee4f547fc59a: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_assign_e39d243f5fbe1e2d: function(arg0, arg1) {
            const ret = Object.assign(getObject(arg0), getObject(arg1));
            return addHeapObject(ret);
        },
        __wbg_call_0f07a299ba787723: function() { return handleError(function (arg0, arg1) {
            const ret = Object.prototype.toString.call(getObject(arg1));
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_export, wasm.__wbindgen_export2);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
        }, arguments); },
        __wbg_call_6137034ef55c9d0f: function() { return handleError(function (arg0, arg1) {
            const ret = getObject(arg0).call(getObject(arg1));
            return addHeapObject(ret);
        }, arguments); },
        __wbg_done_b41a1d26cdb37fb6: function(arg0) {
            const ret = getObject(arg0).done;
            return ret;
        },
        __wbg_entries_fb6397112b1de25f: function(arg0) {
            const ret = Object.entries(getObject(arg0));
            return addHeapObject(ret);
        },
        __wbg_get_31af05bd4842a84f: function() { return handleError(function (arg0, arg1) {
            const ret = Reflect.get(getObject(arg0), getObject(arg1));
            return addHeapObject(ret);
        }, arguments); },
        __wbg_get_658f6698067d9515: function() { return handleError(function (arg0, arg1) {
            const ret = Reflect.get(getObject(arg0), getObject(arg1));
            return addHeapObject(ret);
        }, arguments); },
        __wbg_get_6c896e0571ddae51: function(arg0, arg1) {
            const ret = getObject(arg0)[arg1 >>> 0];
            return addHeapObject(ret);
        },
        __wbg_get_unchecked_288889d017702237: function(arg0, arg1) {
            const ret = getObject(arg0)[arg1 >>> 0];
            return addHeapObject(ret);
        },
        __wbg_get_with_ref_key_6412cf3094599694: function(arg0, arg1) {
            const ret = getObject(arg0)[getObject(arg1)];
            return addHeapObject(ret);
        },
        __wbg_hasOwn_5e07e23a451013c0: function(arg0, arg1) {
            const ret = Object.hasOwn(getObject(arg0), getObject(arg1));
            return ret;
        },
        __wbg_instanceof_ArrayBuffer_a99f175873e5d9b8: function(arg0) {
            let result;
            try {
                result = getObject(arg0) instanceof ArrayBuffer;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_instanceof_Uint8Array_828cef2aaacafc31: function(arg0) {
            let result;
            try {
                result = getObject(arg0) instanceof Uint8Array;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_isArray_e15a2ff68ffdbef2: function(arg0) {
            const ret = Array.isArray(getObject(arg0));
            return ret;
        },
        __wbg_isSafeInteger_717808ad6a54bd9e: function(arg0) {
            const ret = Number.isSafeInteger(getObject(arg0));
            return ret;
        },
        __wbg_isView_87b70d94ddaa60d3: function(arg0) {
            const ret = ArrayBuffer.isView(getObject(arg0));
            return ret;
        },
        __wbg_iterator_e3c31c892080e444: function() {
            const ret = Symbol.iterator;
            return addHeapObject(ret);
        },
        __wbg_keys_440be172f17c0265: function(arg0) {
            const ret = Object.keys(getObject(arg0));
            return addHeapObject(ret);
        },
        __wbg_length_7f3c00c40364105e: function(arg0) {
            const ret = getObject(arg0).length;
            return ret;
        },
        __wbg_length_d4bdea10311bd9cf: function(arg0) {
            const ret = getObject(arg0).length;
            return ret;
        },
        __wbg_new_1dbf7428bba60a42: function(arg0) {
            const ret = new Uint8Array(getObject(arg0));
            return addHeapObject(ret);
        },
        __wbg_new_343a093a3c2ffb4e: function(arg0, arg1) {
            const ret = new Error(getStringFromWasm0(arg0, arg1));
            return addHeapObject(ret);
        },
        __wbg_new_617a8cdb8bb1130e: function() {
            const ret = new Object();
            return addHeapObject(ret);
        },
        __wbg_new_ee2291f50781bf1d: function() {
            const ret = new Array();
            return addHeapObject(ret);
        },
        __wbg_new_from_slice_9a868026ffa4208a: function(arg0, arg1) {
            const ret = new Uint8Array(getArrayU8FromWasm0(arg0, arg1));
            return addHeapObject(ret);
        },
        __wbg_new_from_slice_ca6ad97db1f4779a: function(arg0, arg1) {
            const ret = new Float32Array(getArrayF32FromWasm0(arg0, arg1));
            return addHeapObject(ret);
        },
        __wbg_new_from_slice_f545fd22ddc142b8: function(arg0, arg1) {
            const ret = new Float64Array(getArrayF64FromWasm0(arg0, arg1));
            return addHeapObject(ret);
        },
        __wbg_next_33784799010f1bbe: function(arg0) {
            const ret = getObject(arg0).next;
            return addHeapObject(ret);
        },
        __wbg_next_f4aac29c42af995c: function() { return handleError(function (arg0) {
            const ret = getObject(arg0).next();
            return addHeapObject(ret);
        }, arguments); },
        __wbg_prototypesetcall_bc27214492979395: function(arg0, arg1, arg2) {
            Uint8Array.prototype.set.call(getArrayU8FromWasm0(arg0, arg1), getObject(arg2));
        },
        __wbg_push_2baf45db356cf468: function(arg0, arg1) {
            const ret = getObject(arg0).push(getObject(arg1));
            return ret;
        },
        __wbg_set_145a351398b48c65: function() { return handleError(function (arg0, arg1, arg2) {
            const ret = Reflect.set(getObject(arg0), getObject(arg1), getObject(arg2));
            return ret;
        }, arguments); },
        __wbg_set_6be42768c690e380: function(arg0, arg1, arg2) {
            getObject(arg0)[takeObject(arg1)] = takeObject(arg2);
        },
        __wbg_set_bea140a88be9b277: function(arg0, arg1, arg2) {
            getObject(arg0)[arg1 >>> 0] = takeObject(arg2);
        },
        __wbg_value_f3c585ee8f5ba40c: function(arg0) {
            const ret = getObject(arg0).value;
            return addHeapObject(ret);
        },
        __wbindgen_generic_0000000000000001: function(arg0) {
            // Cast intrinsic for `F64 -> Externref`.
            const ret = arg0;
            return addHeapObject(ret);
        },
        __wbindgen_generic_0000000000000002: function(arg0) {
            // Cast intrinsic for `I64 -> Externref`.
            const ret = arg0;
            return addHeapObject(ret);
        },
        __wbindgen_generic_0000000000000003: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return addHeapObject(ret);
        },
        __wbindgen_generic_0000000000000004: function(arg0) {
            // Cast intrinsic for `U64 -> Externref`.
            const ret = BigInt.asUintN(64, arg0);
            return addHeapObject(ret);
        },
        __wbindgen_object_clone_ref: function(arg0) {
            const ret = getObject(arg0);
            return addHeapObject(ret);
        },
        __wbindgen_object_drop_ref: function(arg0) {
            takeObject(arg0);
        },
    };
    return {
        __proto__: null,
        "./fieldglass_wasm_bg.js": import0,
    };
}

const DisplayFieldHandleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_displayfieldhandle_free(ptr, 1));
const FieldHandleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_fieldhandle_free(ptr, 1));
const HandleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_handle_free(ptr, 1));

function addHeapObject(obj) {
    if (heap_next === heap.length) heap.push(heap.length + 1);
    const idx = heap_next;
    heap_next = heap[idx];

    heap[idx] = obj;
    return idx;
}

function _assertClass(instance, klass) {
    if (!(instance instanceof klass)) {
        throw new Error(`expected instance of ${klass.name}`);
    }
}

function debugString(val) {
    // primitive types
    const type = typeof val;
    if (type == 'number' || type == 'boolean' || val == null) {
        return  `${val}`;
    }
    if (type == 'string') {
        return `"${val}"`;
    }
    if (type == 'symbol') {
        const description = val.description;
        if (description == null) {
            return 'Symbol';
        } else {
            return `Symbol(${description})`;
        }
    }
    if (type == 'function') {
        const name = val.name;
        if (typeof name == 'string' && name.length > 0) {
            return `Function(${name})`;
        } else {
            return 'Function';
        }
    }
    // objects
    if (Array.isArray(val)) {
        const length = val.length;
        let debug = '[';
        if (length > 0) {
            debug += debugString(val[0]);
        }
        for(let i = 1; i < length; i++) {
            debug += ', ' + debugString(val[i]);
        }
        debug += ']';
        return debug;
    }
    // Test for built-in
    const builtInMatches = /\[object ([^\]]+)\]/.exec(toString.call(val));
    let className;
    if (builtInMatches && builtInMatches.length > 1) {
        className = builtInMatches[1];
    } else {
        // Failed to match the standard '[object ClassName]'
        return toString.call(val);
    }
    if (className == 'Object') {
        // we're a user defined class or Object
        // JSON.stringify avoids problems with cycles, and is generally much
        // easier than looping through ownProperties of `val`.
        try {
            return 'Object(' + JSON.stringify(val) + ')';
        } catch (_) {
            return 'Object';
        }
    }
    // errors
    if (val instanceof Error) {
        return `${val.name}: ${val.message}\n${val.stack}`;
    }
    // TODO we could test for more things here, like `Set`s and `Map`s.
    return className;
}

function dropObject(idx) {
    if (idx < 1028) return;
    heap[idx] = heap_next;
    heap_next = idx;
}

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayF64FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat64ArrayMemory0().subarray(ptr / 8, ptr / 8 + len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

let cachedFloat64ArrayMemory0 = null;
function getFloat64ArrayMemory0() {
    if (cachedFloat64ArrayMemory0 === null || cachedFloat64ArrayMemory0.byteLength === 0) {
        cachedFloat64ArrayMemory0 = new Float64Array(wasm.memory.buffer);
    }
    return cachedFloat64ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    return decodeText(ptr >>> 0, len);
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function getObject(idx) { return heap[idx]; }

function handleError(f, args) {
    try {
        return f.apply(this, args);
    } catch (e) {
        wasm.__wbindgen_export3(addHeapObject(e));
    }
}

let heap = new Array(1024).fill(undefined);
heap.push(undefined, null, true, false);

let heap_next = heap.length;

function isLikeNone(x) {
    return x === undefined || x === null;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArrayF64ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 8, 8) >>> 0;
    getFloat64ArrayMemory0().set(arg, ptr / 8);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeObject(idx) {
    const ret = getObject(idx);
    dropObject(idx);
    return ret;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(ptr, len) {
    numBytesDecoded += len;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
        cachedTextDecoder.decode();
        numBytesDecoded = len;
    }
    return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedDataViewMemory0 = null;
    cachedFloat32ArrayMemory0 = null;
    cachedFloat64ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;


    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('fieldglass_wasm_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
