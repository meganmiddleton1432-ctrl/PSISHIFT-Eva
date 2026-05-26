# Converting the Eva LoRA adapter to GGUF (on your own computer)

The repl can't install the conversion tools (Python + torch is too big and
locked down here). But this is a 2-minute job on your Mac/PC. You don't
need to understand any of it — just follow the steps.

## What you need

- A Mac or Windows PC with internet
- About 10 minutes
- The adapter file you sent me — re-download from your Drive link

## Step 1 — Install Python (skip if you already have it)

**Mac:** Open Terminal, paste this, hit enter:
```
brew install python
```
(If `brew` isn't installed: https://brew.sh, one-line installer.)

**Windows:** Go to https://python.org/downloads — click "Download Python",
run the installer, **check the box "Add Python to PATH"** during install.

## Step 2 — Get the conversion tools

Open Terminal (Mac) or Command Prompt (Windows). Paste:

```
pip install torch safetensors numpy transformers gguf sentencepiece
```

Wait 3-5 minutes for it to download. It'll say "Successfully installed…"
when done.

## Step 3 — Download llama.cpp's converter

Paste this:

```
curl -O https://raw.githubusercontent.com/ggerganov/llama.cpp/master/convert_lora_to_gguf.py
```

(On Windows without curl: just open that URL in your browser and save the file.)

You also need the `gguf-py` library it depends on. Easiest way:

```
git clone --depth 1 https://github.com/ggerganov/llama.cpp.git
cd llama.cpp
```

Now you're inside the `llama.cpp` folder with everything you need.

## Step 4 — Unzip the adapter you downloaded from Together

The file from Together is named something like `ft-e67fc4b9-bb68.tar.zst`
(or similar). It's compressed twice.

**Mac:**
```
zstd -d ft-e67fc4b9-bb68.tar.zst
tar -xf ft-e67fc4b9-bb68.tar
```

**Windows:** install 7-Zip (https://7-zip.org), right-click → extract,
then right-click the resulting `.tar` and extract again.

You should end up with a folder containing `adapter_model.safetensors`,
`adapter_config.json`, etc. Remember where it is — let's call it
`~/Downloads/eva-adapter/`.

## Step 5 — Convert

From inside the `llama.cpp` folder, run:

```
python convert_lora_to_gguf.py --base Qwen/Qwen2.5-7B-Instruct ~/Downloads/eva-adapter
```

(Change the path at the end to wherever your adapter folder actually is.)

It'll download the Qwen tokenizer config (~10 MB) and spit out a file
called `Eva-Adapter-F16.gguf` (or similar) in the adapter folder. Should
take under a minute.

That file is ~80 MB. **That's the file we need.**

## Step 6 — Send it to me

Upload `Eva-Adapter-F16.gguf` to Google Drive, share the link, paste it
in chat. I'll do the rest from here (put it in object storage, wire up
the local brain, set the env vars).

---

## If anything breaks

Copy the full red text of the error and paste it to me. Don't try to
fix it — most likely it's a "which python version" or "where did pip
install" thing that's faster for me to diagnose than for you to guess.
