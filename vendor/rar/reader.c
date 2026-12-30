// SPDX-License-Identifier: GPL-3.0-only
#include <archive.h>
#include <archive_entry.h>
#include <stdint.h>
#include <stdlib.h>
#include <locale.h>

#define EX(name) __attribute__((export_name(#name)))
static struct archive *reader;
static struct archive_entry *current;

EX(alloc) void *bytes_alloc(size_t n) {return malloc(n);}
EX(open) int begin(void *data, size_t n) {
    setlocale(LC_ALL, "C.UTF-8");
    reader=archive_read_new();
    if (!reader || archive_read_support_format_rar(reader) || archive_read_support_format_rar5(reader)) return ARCHIVE_FATAL;
    return archive_read_open_memory(reader,data,n);
}
EX(next) int next_entry(void) {return archive_read_next_header(reader,&current);}
EX(path) const char *entry_name(void) {return archive_entry_pathname_utf8(current);}
EX(err) const char *message(void) {return archive_error_string(reader);}
EX(file) int regular(void) {return archive_entry_filetype(current)==AE_IFREG&&!archive_entry_symlink(current)&&!archive_entry_hardlink(current);}
EX(encrypted) int encrypted(void) {return archive_entry_is_encrypted(current);}
EX(size) double size(void) {return archive_entry_size_is_set(current)?(double)archive_entry_size(current):-1;}
EX(read) int read_entry(void *out,size_t n) {return archive_read_data(reader,out,n);}
EX(skip) int skip_entry(void) {return archive_read_data_skip(reader);}
